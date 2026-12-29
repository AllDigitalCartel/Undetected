"""Rebuilds the small test files in tests/fixtures. Needs ffmpeg, c2pa-python and cryptography.

The certificates are made up on the spot and belong to nobody. Every signed file here is a test.
"""
import datetime, io, json, pathlib, subprocess
import c2pa
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

OUT = pathlib.Path(__file__).resolve().parent.parent / "tests" / "fixtures"
OUT.mkdir(parents=True, exist_ok=True)
AI = "http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"
CAMERA = "http://cv.iptc.org/newscodes/digitalsourcetype/digitalCapture"


def ff(*args):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *map(str, args)], check=True)


def certs():
    now = datetime.datetime(2026, 1, 1, tzinfo=datetime.timezone.utc)
    end = now + datetime.timedelta(days=3650)
    name = lambda cn: x509.Name([
        x509.NameAttribute(NameOID.ORGANIZATION_NAME, "Test Song Maker"),
        x509.NameAttribute(NameOID.COMMON_NAME, cn)])
    ck, k = (ec.generate_private_key(ec.SECP256R1()) for _ in range(2))
    ski = x509.SubjectKeyIdentifier.from_public_key(ck.public_key())
    aki = x509.AuthorityKeyIdentifier.from_issuer_subject_key_identifier(ski)

    def usage(ca):
        return x509.KeyUsage(not ca, False, False, False, False, ca, ca, False, False)

    def base(subject, key):
        return (x509.CertificateBuilder().subject_name(name(subject)).issuer_name(name("Test Root"))
                .public_key(key.public_key()).serial_number(x509.random_serial_number())
                .not_valid_before(now).not_valid_after(end))
    ca = (base("Test Root", ck).add_extension(x509.BasicConstraints(True, None), True)
          .add_extension(usage(True), True).add_extension(ski, False).sign(ck, hashes.SHA256()))
    leaf = (base("Test Signer", k).add_extension(x509.BasicConstraints(False, None), True)
            .add_extension(usage(False), True).add_extension(aki, False)
            .add_extension(x509.SubjectKeyIdentifier.from_public_key(k.public_key()), False)
            .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.EMAIL_PROTECTION]), False)
            .sign(ck, hashes.SHA256()))
    pem = lambda c: c.public_bytes(serialization.Encoding.PEM).decode()
    key = k.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                          serialization.NoEncryption()).decode()
    return pem(leaf) + pem(ca), key, pem(ca)


def sign(src, dst, mime, source_type, chain, key):
    manifest = {
        "claim_generator_info": [{"name": "Test Song Maker", "version": "1.0"}],
        "title": dst.name, "format": mime,
        "assertions": [{"label": "c2pa.actions.v2", "data": {"actions": [
            {"action": "c2pa.created", "digitalSourceType": source_type,
             "softwareAgent": {"name": "Test Song Maker"}}]}}]}
    signer = c2pa.Signer.from_info(c2pa.C2paSignerInfo(b"es256", chain.encode(), key.encode(), None))
    out = io.BytesIO()
    with open(src, "rb") as f:
        c2pa.Builder(json.dumps(manifest)).sign(signer, mime, f, out)
    dst.write_bytes(out.getvalue())


tone = ["-f", "lavfi", "-i", "sine=frequency=330:duration=4:sample_rate=44100"]
pic = ["-f", "lavfi", "-i", "testsrc=size=160x90:rate=10:duration=4"]
clean = OUT / "clean.mp3"
ff(*tone, "-b:a", "64k", "-metadata", "title=Suno Sunrise", "-metadata", "artist=Test Band", clean)
ff(*tone, "-b:a", "64k", "-metadata", "comment=made with suno; id=test", OUT / "note-only.mp3")
ff(*tone, "-ar", "16000", "-metadata", "comment=made with suno; id=test", OUT / "note-only.wav")
ff(*pic, *tone, "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", OUT / "clean.mp4")
ff(*pic, *tone, "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac",
   "-movflags", "use_metadata_tags", "-metadata",
   'AIGC={"Label":"1","ContentProducer":"test","ProduceID":"1"}', OUT / "aigc.mp4")
ff(*pic, "-c:v", "libvpx-vp9", "-b:v", "50k", OUT / "clean.webm")

chain, key, root = certs()
(OUT / "test-root.pem").write_text(root)
sign(clean, OUT / "signed-ai.mp3", "audio/mpeg", AI, chain, key)
sign(OUT / "note-only.wav", OUT / "signed-ai.wav", "audio/wav", AI, chain, key)
sign(OUT / "clean.mp4", OUT / "signed-ai.mp4", "video/mp4", AI, chain, key)
sign(OUT / "clean.mp4", OUT / "signed-camera.mp4", "video/mp4", CAMERA, chain, key)
edited = bytearray((OUT / "signed-ai.mp3").read_bytes())
edited[-2000] ^= 0xFF
(OUT / "signed-then-edited.mp3").write_bytes(edited)
print(*sorted(f"{p.stat().st_size:>8} {p.name}" for p in OUT.iterdir()), sep="\n")
