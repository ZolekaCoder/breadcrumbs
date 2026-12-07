// The settings page: where checks are sent, and the access code for an online copy.
import { allowedServer, loadSettings, LOCAL_SERVER } from './config';

const form = document.getElementById('form') as HTMLFormElement;
const server = document.getElementById('server') as HTMLInputElement;
const code = document.getElementById('code') as HTMLInputElement;
const status = document.getElementById('status') as HTMLSpanElement;
const radios = [...form.querySelectorAll<HTMLInputElement>('input[name="where"]')];

const online = () => radios.find((r) => r.checked)?.value === 'online';
const sync = () => {
  server.disabled = code.disabled = !online();
};
radios.forEach((r) => r.addEventListener('change', sync));

void loadSettings().then((s) => {
  const isOnline = s.server !== LOCAL_SERVER;
  radios.find((r) => r.value === (isOnline ? 'online' : 'local'))!.checked = true;
  server.value = isOnline ? s.server : '';
  code.value = s.code;
  sync();
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  status.className = '';
  if (!online()) {
    await chrome.storage.local.set({ server: LOCAL_SERVER, code: '' });
    status.textContent = 'Saved. Checks go to this computer.';
    return;
  }
  const url = server.value.trim().replace(/\/+$/, '');
  if (!allowedServer(url)) {
    status.className = 'bad';
    status.textContent = 'Use the https://….onrender.com address Render gave you.';
    return;
  }
  if (!code.value.trim()) {
    status.className = 'bad';
    status.textContent = 'Add the access code.';
    return;
  }
  await chrome.storage.local.set({ server: url, code: code.value.trim() });
  status.textContent = 'Saved. Checks go to your online copy.';
});
