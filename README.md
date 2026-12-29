# Flag Finder

A web page that checks a song or video for signs that AI made it. It only reads files. It never changes them, and they never leave your device.

## What it looks for

| Check | What it finds | How strong |
| --- | --- | --- |
| Signed label (C2PA) | A signed note that says how the file was made. It also shows if the file was changed later. | Strong |
| Text tags | Notes like "made with suno", and the `AIGC` tag used in China | Hint |
| Sound pattern | Evenly spaced spikes in the high sounds, which many AI music tools leave | Hint, experimental |

## What it can't do

- **SynthID in songs and videos:** only Google's own checker, [synthid.com](https://synthid.com/), can read it. Google's developer API handles images only (checked December 2026).
- **AI frame timing in video:** we found no reliable public test, so the page doesn't guess.
- **Prove a file is not AI:** labels and tags can get lost, and some AI tools add none.
- **Check who the signer is:** not yet. Save the [official C2PA trust list](https://opensource.contentauthenticity.org/docs/conformance/trust-lists) as `public/trust/anchors.pem` and build again to turn this on.

The sound test has only been tried on computer-made test sounds, not on a big set of real songs. Don't use it to accuse anyone.

## Run it

```sh
npm install
npm run dev        # open the page while you work on it
npm test           # test the tag, sound and result rules
npm run test:page  # test the whole page in a browser (needs Playwright)
npm run build      # make the finished site in dist/
```

`scripts/make_fixtures.py` rebuilds the test files. They are signed with made-up test certificates.
