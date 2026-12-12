import json
import subprocess
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

import run


class Agents(unittest.TestCase):
    def test_parallel(self):
        jobs = run.prepare(json.loads((run.HERE / 'plan.json').read_text()))
        barrier = threading.Barrier(3, timeout=5)

        def ask(prompt):
            barrier.wait()
            return [{'old': "'use strict';", 'new': "'use strict';\n// offline"}], 20

        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            self.assertEqual(run.run(jobs, ask, folder), 0)
            patches = list(folder.glob('*.patch'))
            self.assertEqual(len(patches), 3)
            subprocess.run(['git', 'apply', '--check', *patches], cwd=run.GAME.parent, check=True)

    def test_twelve_parallel_jobs(self):
        barrier = threading.Barrier(12, timeout=5)
        jobs = {f'walk/{i}.js': ('old', str(i)) for i in range(12)}

        def ask(prompt):
            barrier.wait()
            return [dict(old='old', new=prompt)], 1

        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(run.run(jobs, ask, Path(tmp)), 0)
            self.assertEqual(len(list(Path(tmp).glob('*.patch'))), 12)
        with self.assertRaises(ValueError):
            run.prepare([{}] * 25)

    def test_bad_edits(self):
        for edits in [[dict(old='a', new='b')], [dict(old='abc', new='z'), dict(old='bc', new='x')]]:
            with self.assertRaises(ValueError):
                run.patch('walk/x.js', 'abca', edits)

    def test_duplicate_target(self):
        with self.assertRaises(ValueError):
            run.prepare([dict(file='tests/banks.test.js', task='test')] * 2)

    def test_path(self):
        with self.assertRaises(ValueError):
            run.source('walk/../../secret.js')

    def test_partial_failure(self):
        jobs = {'walk/a.js': ('abc', 'a'), 'walk/b.js': ('abc', 'x')}
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            self.assertEqual(run.run(jobs, lambda p: ([dict(old=p, new='z')], 1), folder), 1)
            self.assertEqual([p.name for p in folder.iterdir()], ['walk-a.js.patch'])

    @patch('run.urllib.request.build_opener')
    def test_api(self, opener):
        message = dict(content=json.dumps(dict(edits=[dict(old='a', new='b')])))
        response = dict(model='deepseek-v4-pro', choices=[dict(finish_reason='stop', message=message)], usage=dict(total_tokens=7))
        send = opener.return_value.open
        send.return_value.__enter__.return_value.read.return_value = json.dumps(response)
        edits, count = run.request('prompt', run.DEFAULT_MODEL, 'fake-key')
        req = send.call_args.args[0]
        self.assertEqual(req.get_header('Authorization'), 'Bearer fake-key')
        payload = json.loads(req.data)
        self.assertEqual(payload['model'], 'deepseek-v4-pro')
        self.assertEqual(payload['thinking'], {'type': 'enabled'})
        self.assertEqual(payload['reasoning_effort'], 'max')
        self.assertEqual(payload['max_tokens'], 16384)
        self.assertNotIn(b'fake-key', req.data)
        self.assertEqual((edits[0]['new'], count), ('b', 7))

    @patch('run.urllib.request.build_opener')
    def test_wrong_model(self, opener):
        send = opener.return_value.open
        send.return_value.__enter__.return_value.read.return_value = '{"model":"deepseek-flash"}'
        with self.assertRaisesRegex(ValueError, 'Unexpected model'):
            run.request('prompt', run.DEFAULT_MODEL, 'fake-key')
