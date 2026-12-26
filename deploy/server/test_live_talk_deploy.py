import fcntl
import hashlib
import io
import json
from pathlib import Path
import runpy
import tarfile
import tempfile
import unittest
from unittest.mock import patch


SHA = "a" * 40
TAGS = [f"live-talk-web:{SHA}", f"live-talk-api:{SHA}"]
COMMAND = f"deploy {SHA}"
COMPOSE = b"services: {}\n"
BLOB = "blobs/sha256/" + "b" * 64


def make_tar(entries):
    result = io.BytesIO()
    with tarfile.open(fileobj=result, mode="w", format=tarfile.USTAR_FORMAT) as archive:
        for name, data, kind in entries:
            member = tarfile.TarInfo(name)
            member.type = kind
            member.size = len(data)
            if kind in (tarfile.SYMTYPE, tarfile.LNKTYPE):
                member.linkname = ".env"
            archive.addfile(member, io.BytesIO(data))
    return result.getvalue()


def file_entry(name, data):
    return name, data, tarfile.REGTYPE


def bundle(tags=TAGS, extra=(), compose=COMPOSE, oci_name=None):
    manifest = [{"Config": BLOB, "RepoTags": [tag], "Layers": []} for tag in tags]
    index = {"manifests": [
        {"annotations": {
            "io.containerd.image.name": oci_name or f"docker.io/library/{tag}",
            "org.opencontainers.image.ref.name": SHA,
        }}
        for tag in TAGS
    ]}
    images = make_tar([
        file_entry("manifest.json", json.dumps(manifest).encode()),
        file_entry("index.json", json.dumps(index).encode()),
        file_entry(BLOB, b"{}"),
    ])
    return make_tar([
        file_entry("compose.sha256", hashlib.sha256(compose).hexdigest().encode() + b"\n"),
        file_entry("images.tar", images),
        ("scripts", b"", tarfile.DIRTYPE),
        file_entry("scripts/new.json", b'{"title":"New"}\n'),
        *extra,
    ])


class DeployTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.root.joinpath("docker-compose.yml").write_bytes(COMPOSE)
        self.env = b"DOMAIN=server.example\nLLM_API_KEY=local-value\nIMAGE_TAG=old\n"
        self.root.joinpath(".env").write_bytes(self.env)
        self.root.joinpath("scripts").mkdir()
        self.root.joinpath("scripts/old.json").write_text("{}")
        self.deploy = runpy.run_path(str(Path(__file__).with_name("live-talk-deploy")))["deploy"]
        docker = self.root / "docker"
        docker.write_text("""#!/bin/sh
set -eu
printf '%s\n' "$*" >> docker.log
case "$1" in
  load) cat > loaded.tar ;;
  images) printf '%s:old\n%s:%s\n' "$2" "$2" "$IMAGE_TAG" ;;
  compose) test ! -e fail-compose ;;
esac
""")
        docker.chmod(0o755)
        patcher = patch.dict(self.deploy.__globals__, {"DOCKER": str(docker)})
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_deploys_and_preserves_server_settings(self):
        self.deploy(self.root, COMMAND, io.BytesIO(bundle()))
        self.assertEqual(sorted(p.name for p in (self.root / "scripts").iterdir()), ["new.json"])
        env = self.root.joinpath(".env").read_bytes()
        self.assertIn(b"DOMAIN=server.example\nLLM_API_KEY=local-value\n", env)
        self.assertTrue(env.endswith(f"IMAGE_TAG={SHA}\n".encode()))
        with tarfile.open(self.root / "loaded.tar") as images:
            self.assertEqual(set(images.getnames()), {BLOB, "manifest.json"})
            self.assertEqual([tag for image in json.load(images.extractfile("manifest.json"))
                              for tag in image["RepoTags"]], TAGS)
        log = self.root.joinpath("docker.log").read_text()
        self.assertIn("--wait --wait-timeout 120", log)
        self.assertIn("rmi live-talk-web:old", log)
        self.assertIn("rmi live-talk-api:old", log)
        self.assertNotIn(f"rmi {TAGS[0]}", log)
        self.assertEqual(list(self.root.glob(".deploy-*")), [])

    def test_rejects_before_docker_or_live_file_changes(self):
        for command, data, reason in [
            ("scp -t .", b"", "command"),
            ("deploy " + "A" * 40, b"", "command"),
            (COMMAND + "\n", b"", "command"),
            (COMMAND, bundle(tags=[TAGS[0], "caddy:2-alpine"]), "RepoTags"),
            (COMMAND, bundle(oci_name="docker.io/library/caddy:2-alpine"), "OCI"),
            (COMMAND, bundle(extra=[file_entry("scripts/../bad.json", b"{}")]), "bundle entry"),
            (COMMAND, bundle(extra=[file_entry("/scripts/bad.json", b"{}")]), "bundle entry"),
            (COMMAND, bundle(extra=[("scripts/link.json", b"", tarfile.SYMTYPE)]), "bundle entry"),
            (COMMAND, bundle(extra=[("scripts/link.json", b"", tarfile.LNKTYPE)]), "bundle entry"),
            (COMMAND, bundle(compose=b"stale"), "compose SHA-256"),
        ]:
            with self.subTest(command=command, reason=reason):
                with self.assertRaisesRegex(ValueError, reason):
                    self.deploy(self.root, command, io.BytesIO(data))
                self.assertFalse(self.root.joinpath("docker.log").exists())
                self.assertEqual(self.root.joinpath(".env").read_bytes(), self.env)
                self.assertTrue(self.root.joinpath("scripts/old.json").is_file())
                self.assertEqual(list(self.root.glob(".deploy-*")), [])

    def test_compose_failure_restores_scripts(self):
        self.root.joinpath("fail-compose").touch()
        with self.assertRaisesRegex(ValueError, "docker compose .* up"):
            self.deploy(self.root, COMMAND, io.BytesIO(bundle()))
        self.assertEqual(self.root.joinpath(".env").read_bytes(), self.env)
        self.assertTrue(self.root.joinpath("scripts/old.json").is_file())
        self.assertFalse(self.root.joinpath("scripts/new.json").exists())
        self.assertEqual(list(self.root.glob(".deploy-*")), [])

    def test_rejects_concurrent_and_oversized_uploads(self):
        with (self.root / ".deploy.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            with self.assertRaisesRegex(ValueError, "another deployment"):
                self.deploy(self.root, COMMAND, io.BytesIO())
        with patch.dict(self.deploy.__globals__, {"MAX_BUNDLE": 10}):
            with self.assertRaisesRegex(ValueError, "bundle exceeds"):
                self.deploy(self.root, COMMAND, io.BytesIO(b"0" * 11))
        self.assertFalse(self.root.joinpath("docker.log").exists())
        self.assertEqual(list(self.root.glob(".deploy-*")), [])


if __name__ == "__main__":
    unittest.main()
