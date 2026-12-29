# Flag Finder

A web page that checks a song or video for signs that AI made it. It only reads files. It never changes them, and they never leave your device.

## What it looks for

| Check | What it finds | How strong |
| --- | --- | --- |
| Signed label (C2PA) | A signed note that says how the file was made. It also shows if the file was changed later. | Strong |
| Text tags | Notes like "made with suno", and the `AIGC` tag used in China | Hint |
| Sound pattern | Tiny bumps in the high sounds, like the ones in Suno and Udio songs | Hint |

## What it can't do

- **SynthID in songs and videos:** only Google's own checker, [synthid.com](https://synthid.com/), can read it. Google's developer API handles images only (checked December 2026).
- **AI frame timing in video:** we found no reliable public test, so the page doesn't guess.
- **Prove a file is not AI:** labels and tags can get lost, and some AI tools add none.
- **Catch every AI music tool:** the sound test only learned from Suno and Udio.

## How good is the sound test?

We tried it on 590 songs that were not used to build it (December 2026):

| Songs | Count | Flagged as AI |
| --- | --- | --- |
| Suno, 2026 ([source](https://huggingface.co/datasets/RareConcepts/suno-reggae-test-dataset)) | 160 | 158 |
| Udio ([source](https://huggingface.co/datasets/blanchon/udio_dataset), part 200) | 70 | 70 |
| Human ([source](https://huggingface.co/datasets/Lucasgitguy-co/FMA-CC-BY-Text-to-Music)) | 360 | 1 |

It learned from other songs: [Suno](https://huggingface.co/datasets/robertbschuette/suno-ai-music-dataset), [Udio](https://huggingface.co/datasets/blanchon/udio_dataset) (parts 0 and 100) and [human](https://huggingface.co/datasets/Lucasgitguy-co/FMA-CC0-Text-to-Music). Songs saved with the high sounds cut off can't be judged, and the page says so. New versions of Suno or Udio may sound different, so test it again now and then. Don't use it alone to accuse anyone.

## Known signers

`public/trust/anchors.pem` comes from the Content Authenticity Initiative's checker (`https://verify.contentauthenticity.org/trust/anchors.pem`). It is their interim list, not the newer [official C2PA list](https://opensource.contentauthenticity.org/docs/conformance/trust-lists). A signer that is missing from it can still be real.

## Run it

```sh
npm install
npm run dev        # open the page while you work on it
npm test           # test the tag, sound and result rules
npm run test:page  # test the whole page in a browser (needs Playwright)
npm run build      # make the finished site in dist/
```

`scripts/make_fixtures.py` rebuilds the test files. They are signed with made-up test certificates. `scripts/train_sound_model.py` rebuilds the sound test from folders of songs.
