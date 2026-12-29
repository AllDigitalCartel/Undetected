// Reads C2PA Content Credentials: a signed label that says how a file was made.
// The signature check itself is done by the official open-source C2PA library.
import { createC2pa, Reader, Context } from '@contentauth/c2pa-web';
import wasmSrc from '@contentauth/c2pa-web/resources/c2pa.wasm?url';

const TYPES = {
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', flac: 'audio/flac', mp4: 'video/mp4', m4v: 'video/mp4',
  mov: 'video/quicktime', avi: 'video/avi',
};

let engine;
let context;
let hasList = false;

// Known signers, from the Content Authenticity Initiative's own checker. See README for the source.
async function trustAnchors() {
  try {
    const reply = await fetch('./trust/anchors.pem');
    const text = reply.ok ? await reply.text() : '';
    return text.includes('BEGIN CERTIFICATE') ? text : '';
  } catch {
    return '';
  }
}

async function start() {
  const trust = await trustAnchors();
  hasList = Boolean(trust);
  context = new Context({
    // Nothing about the file may leave this device, so both online lookups are off.
    verify: { verifyTrust: hasList, remoteManifestFetch: false, ocspFetch: false },
    ...(trust && { trust: { trustAnchors: trust } }),
  });
  return createC2pa({ wasmSrc: new URL(wasmSrc, document.baseURI).href });
}

const AI = /digitalsourcetype\/(trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia)\b/;

/** Turns the library's report into one of our results. */
export function explain(store) {
  const manifests = store.manifests ?? {};
  const active = manifests[store.active_manifest];
  if (!active) return { status: 'unknown', title: 'Label could not be read', facts: ['There is a signed label, but it is damaged.'] };

  const saysAi = (m) => AI.test(JSON.stringify(m.assertions ?? []));
  const whole = JSON.stringify(active.assertions ?? []).match(AI)?.[1] === 'trainedAlgorithmicMedia';
  const older = Object.values(manifests).some((m) => m !== active && saysAi(m));
  const ai = saysAi(active) || older;
  const broken = store.validation_state === 'Invalid';
  const trusted = store.validation_state === 'Trusted';
  const signer = active.signature_info?.issuer || active.signature_info?.common_name;
  const tool = active.claim_generator_info?.[0]?.name;

  const facts = [];
  if (ai) facts.push(whole ? 'The label says this file was made with AI.' : 'The label says part of this file was made with AI.');
  else facts.push('The label doesn’t mention AI.');
  if (tool) facts.push(`Made with: ${tool}`);
  if (signer) facts.push(`Signed by: ${signer}`);
  if (/c2pa\.watermarked/.test(JSON.stringify(Object.values(manifests).map((m) => m.assertions)))) {
    facts.push('The label says a hidden watermark was added too.');
  }
  if (broken) {
    facts.push('The file or its label was changed after it was signed, so the label can’t be trusted.');
    return { status: ai ? 'hint' : 'unknown', title: ai ? 'Broken AI label' : 'Broken label', facts };
  }
  facts.push(trusted
    ? 'The file matches its label, and the signer is on the list of known signers.'
    : hasList
      ? 'The file matches its label. The signer isn’t on our list of known signers, so the name isn’t confirmed.'
      : 'The file matches its label. The signer’s name was not checked.');
  return { status: ai ? 'found' : 'clear', title: ai ? 'Signed AI label' : 'Signed label, no AI', facts, trusted };
}

export async function checkCredentials(file) {
  const type = TYPES[file.name?.split('.').pop().toLowerCase()];
  if (!type) return { status: 'unknown', title: 'Signed label not checked', facts: ['This file type can’t be checked for a signed label here.'] };
  engine ??= start();
  let reader;
  try {
    reader = await Reader.fromBlob(await engine, type, file, context);
    if (!reader) return none;
    return explain(await reader.manifestStore());
  } catch (error) {
    if (/no (jumbf|c2pa|claim|manifest)|not ?found/i.test(String(error?.message ?? error))) return none;
    console.warn('Content Credentials check failed:', error);
    return { status: 'unknown', title: 'Signed label not checked', facts: ['The label checker could not read this file.'] };
  } finally {
    await reader?.free();
  }
}

const none = { status: 'clear', title: 'No signed label', facts: ['Labels often get lost when a file is saved again or uploaded.'] };
