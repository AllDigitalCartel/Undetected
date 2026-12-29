import { checkCredentials } from './credentials.js';
import { checkTags } from './tags.js';
import { checkSpectrum } from './spectrum.js';
import { verdict } from './verdict.js';

const $ = (id) => document.getElementById(id);
const KINDS = { credentials: 'Signed label', tags: 'Text tags', spectrum: 'Sound pattern' };
const WORDS = { found: 'AI flag', hint: 'Hint', clear: 'Nothing found', unknown: 'Not checked' };

const make = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text; // File names and tags come from strangers, so never use innerHTML.
  if (className) node.className = className;
  return node;
};

function card(kind, { status, title, facts }) {
  const box = make('article');
  box.dataset.kind = kind;
  box.dataset.status = status;
  const list = make('ul');
  list.append(...facts.map((fact) => make('li', fact)));
  box.append(make('span', '', `flag ${status}`), make('p', `${KINDS[kind]}: ${WORDS[status]}`, 'kind'), make('h3', title), list);
  return box;
}

const failed = (error) => {
  console.warn(error);
  return { status: 'unknown', title: 'This check stopped', facts: ['Something went wrong with this check. Try the file again.'] };
};

let latest = 0;

async function check(file) {
  if (!file) return;
  const turn = ++latest;
  $('prompt').textContent = `Checking ${file.name}…`;
  $('result').hidden = true;
  const [credentials, tags, spectrum] = await Promise.all(
    [checkCredentials, checkTags, checkSpectrum].map((run) => run(file).catch(failed)));
  if (turn !== latest) return; // A newer file was picked while this one was running.

  const checks = { credentials, tags, spectrum };
  let sum = verdict(checks);
  if (Object.values(checks).every((c) => c.status === 'unknown')) {
    sum = { level: 'unknown', title: 'Couldn’t check this file', text: 'Try an MP3, WAV or MP4.' };
  }
  $('verdict').dataset.level = sum.level;
  $('name').textContent = file.name;
  $('title').textContent = sum.title;
  $('text').textContent = sum.text;
  $('checks').replaceChildren(...Object.entries(checks).map(([kind, result]) => card(kind, result)));
  $('prompt').textContent = 'Drop another song or video here';
  $('result').hidden = false;
  $('result').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

$('file').addEventListener('change', (event) => {
  check(event.target.files[0]);
  event.target.value = '';
});
for (const name of ['dragenter', 'dragover', 'dragleave', 'drop']) {
  addEventListener(name, (event) => {
    event.preventDefault();
    $('drop').classList.toggle('over', name === 'dragenter' || name === 'dragover');
    if (name === 'drop') check(event.dataTransfer.files[0]);
  });
}
