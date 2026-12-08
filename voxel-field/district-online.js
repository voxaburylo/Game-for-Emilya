/* The operator supplies one WebSocket endpoint for the shared district.
 * Credentials are only passed to the current Luanti session. */
async function districtLogin() {
    const response = await fetch('district-server.json', {cache: 'no-store'});
    if (!response.ok) throw new Error('Не удалось загрузить адрес общего района.');
    const {gateway} = await response.json();
    const dialog = document.createElement('dialog');
    dialog.className = 'river-sheet river-login';
    document.body.append(dialog);
    dialog.innerHTML = '<h2>Общий район</h2>';
    if (!gateway) {
        const info = document.createElement('p');
        info.textContent = 'Постоянный сервер ещё не подключён.';
        const local = document.createElement('a');
        local.href = '?world=riverside';
        local.textContent = 'Открыть свой район';
        dialog.append(info,local);
        dialog.showModal();
        return null;
    }
    const url = new URL(gateway, location.href);
    const localGateway = location.hostname === '127.0.0.1' && url.hostname === '127.0.0.1';
    if (url.protocol !== 'wss:' && !(url.protocol === 'ws:' && localGateway)) {
        throw new Error('Для общего сервера нужен защищённый адрес WSS.');
    }
    const form = document.createElement('form');
    form.innerHTML = '<label>Имя в игре<input name="player" required maxlength="20" pattern="[A-Za-z0-9_-]+" autocomplete="username"></label>' +
        '<label>Пароль игрока<input name="secret" type="password" required autocomplete="current-password"></label>' +
        '<button type="submit">Войти в район</button>';
    dialog.append(form);
    dialog.showModal();
    return new Promise(resolve => {
        dialog.addEventListener('cancel', event => event.preventDefault());
        form.addEventListener('submit', event => {
            event.preventDefault();
            const login = {gateway:url.href, name:form.elements.player.value, password:form.elements.secret.value};
            form.reset();
            dialog.close();
            dialog.remove();
            resolve(login);
        }, {once:true});
    });
}
