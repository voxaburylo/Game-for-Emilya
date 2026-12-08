"""WebSocket transport for this one Luanti server on loopback; run behind HTTPS."""
import asyncio
import ipaddress
import os
import secrets
import socket
import struct
import time

from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed

ORIGIN = os.environ.get("RIVERSIDE_ORIGIN", "http://127.0.0.1:30331")
WS_PORT = int(os.environ.get("RIVERSIDE_WS_PORT", "30332"))
GAME_PORT = int(os.environ.get("RIVERSIDE_GAME_PORT", "30333"))
GAME = ("127.0.0.1", GAME_PORT)
WIRE_ADDRESS = ipaddress.ip_address("::ffff:192.0.2.42").packed
HEADER = struct.Struct("!I16sHH")
MAGIC = 0x778B4CF6

# Each NEWADDR/BIND handshake uses two different WebSockets.
# Unused handshakes expire, including clients that close the tab mid-launch.
pending = {}

def new_address():
    now = time.monotonic()
    for key in list(pending):
        if pending[key] <= now:
            del pending[key]
    if len(pending) >= 128:
        return None
    secret = secrets.token_hex(8)
    pending[secret] = now + 90
    virtual_ip = ipaddress.IPv6Address((0xfd00 << 112) | secrets.randbits(64))
    return f"ADDR {virtual_ip} {secret} {secrets.token_hex(8)}"

async def send_game_packets(ws, udp):
    loop = asyncio.get_running_loop()
    while True:
        payload = await loop.sock_recv(udp, 65507)
        await ws.send(HEADER.pack(MAGIC, WIRE_ADDRESS, GAME_PORT, len(payload)) + payload)

async def handle(ws):
    if ws.request.path != "/":
        await ws.close(code=1008, reason="Unknown endpoint")
        return
    reader = None
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as udp:
        udp.setblocking(False)
        udp.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 2 * 1024 * 1024)
        udp.connect(GAME)
        try:
            async for message in ws:
                if isinstance(message, bytes):
                    if reader is None or len(message) < HEADER.size:
                        break
                    tag, address, port, count = HEADER.unpack_from(message)
                    payload = message[HEADER.size:]
                    if (tag, address, port, count) != (MAGIC, WIRE_ADDRESS, GAME_PORT, len(payload)):
                        continue
                    await asyncio.get_running_loop().sock_sendall(udp, payload)
                elif reader is not None or len(message) > 255:
                    break
                elif message.startswith("PING"):
                    await ws.send("PONG" + message[4:])
                elif message == "NEWADDR":
                    response = new_address()
                    if response is None:
                        break
                    await ws.send(response)
                else:
                    words = message.split()
                    if len(words) != 4 or words[0] != "BIND" or words[2] != "UDP":
                        break
                    if pending.pop(words[1], 0) <= time.monotonic():
                        await ws.send("BIND FAILED")
                        break
                    await ws.send("BIND OK")
                    reader = asyncio.create_task(send_game_packets(ws, udp))
        except ConnectionClosed:
            pass
        finally:
            if reader:
                reader.cancel()
                await asyncio.gather(reader, return_exceptions=True)

async def main():
    async with serve(handle, "127.0.0.1", WS_PORT, origins=[ORIGIN], max_size=65536):
        await asyncio.Future()

if __name__ == "__main__":
    asyncio.run(main())
