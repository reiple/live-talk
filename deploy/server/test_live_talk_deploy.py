import fcntl
import hashlib
import io
import json
import os
from pathlib import Path
import runpy
import select
import shutil
import signal
import subprocess
import sys
import tarfile
import tempfile
import unittest
from unittest.mock import patch


SHA = "a" * 40
TAGS = [f"live-talk-web:{SHA}", f"live-talk-api:{SHA}"]
COMMAND = f"deploy {SHA}"
COMPOSE = b"services: {}\n"
BLOB = "blobs/sha256/" + "b" * 64
DEPLOY_SCRIPT = Path(__file__).with_name("live-talk-deploy")


def make_tar(entries, format=tarfile.USTAR_FORMAT):
    result = io.BytesIO()
    with tarfile.open(fileobj=result, mode="w", format=format) as archive:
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


def bundle(tags=TAGS, extra=(), compose=COMPOSE, oci_name=None, config=b"{}",
           image_extra=(), image_format=tarfile.USTAR_FORMAT):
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
        file_entry(BLOB, config),
        *image_extra,
    ], format=image_format)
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
        self.root = Path(temp.name) / "live-talk"
        self.root.mkdir()
        self.root.joinpath("docker-compose.yml").write_bytes(COMPOSE)
        self.env = b"DOMAIN=server.example\nLLM_API_KEY=local-value\nIMAGE_TAG=old\n"
        self.root.joinpath(".env").write_bytes(self.env)
        self.root.joinpath("scripts").mkdir()
        self.root.joinpath("scripts/old.json").write_text("{}")
        self.deploy = runpy.run_path(str(DEPLOY_SCRIPT))["deploy"]
        docker = self.root / "docker"
        docker.write_text("""#!/bin/sh
set -eu
printf '%s\n' "$*" >> docker.log
case "$1" in
  load) cat > loaded.tar ;;
  images) printf '%s:old\n' "$2" ;;
  image)
    if [ "$2" = ls ]; then
      if [ -e same-tag ] || { [ "${4##*:}" = old ] && [ ! -e missing-images ]; }; then
        printf 'sha256:previous\n'
      fi
    fi ;;
  compose)
    case " $* " in
      *' config '*)
        grep '^IMAGE_TAG=' .env | tail -1
        ;;
      *' up '*)
        if [ -z "${IMAGE_TAG:-}" ]; then
          test -f scripts/old.json
          if [ -e disconnect ]; then
            kill -HUP "$PPID"
            kill -PIPE "$PPID"
            printf 'recovery stdout\n'
            printf 'recovery stderr\n' >&2
          fi
          printf 'previous release\n' > running
        else
          test -f scripts/new.json
          printf 'new release\n' > running
          case " $* " in
            *' --wait '*)
              if [ -e disconnect ]; then
                printf 'compose waiting\n'
                while [ ! -e continue-compose ]; do sleep 0.02; done
                if [ ! -e silent-compose ]; then exec /usr/bin/printf 'still waiting\n'; fi
              fi
              test ! -e fail-compose
              ;;
          esac
        fi
        ;;
      *' rm '*) rm -f running ;;
    esac
    ;;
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
        self.assertIn("image rm --no-prune live-talk-web:old", log)
        self.assertIn("image rm --no-prune live-talk-api:old", log)
        self.assertNotIn(f"image rm --no-prune {TAGS[0]}", log)
        self.assertEqual(list(self.root.glob(".deploy-*")), [])

    def test_rejects_before_docker_or_live_file_changes(self):
        for command, data, reason in [
            ("scp -t .", b"", "command"),
            ("deploy " + "A" * 40, b"", "command"),
            (COMMAND + "\n", b"", "command"),
            (COMMAND, bundle(tags=[TAGS[0], "caddy:2-alpine"]), "RepoTags"),
            (COMMAND, bundle(oci_name="docker.io/library/caddy:2-alpine"), "OCI"),
            (COMMAND, bundle(config=b" " * (1024 * 1024 + 1)), "image config too large"),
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

    def test_rejects_extended_tar_headers(self):
        for kind, data in [
            ("PAX", bundle(image_format=tarfile.PAX_FORMAT,
                           image_extra=[file_entry("p" * 102, b"")])),
            ("GNU longname", bundle(image_format=tarfile.GNU_FORMAT,
                                    image_extra=[file_entry("g" * 102, b"")])),
            ("GNU sparse", bundle(image_format=tarfile.GNU_FORMAT,
                                  image_extra=[("sparse", b"", tarfile.GNUTYPE_SPARSE)])),
        ]:
            with self.subTest(kind=kind):
                with self.assertRaisesRegex(ValueError, "unsupported tar header"):
                    self.deploy(self.root, COMMAND, io.BytesIO(data))
                self.assertFalse(self.root.joinpath("docker.log").exists())

    def test_compose_failure_restores_scripts(self):
        self.root.joinpath("fail-compose").touch()
        with self.assertRaisesRegex(ValueError, "docker compose .* up"):
            self.deploy(self.root, COMMAND, io.BytesIO(bundle()))
        self.assertEqual(self.root.joinpath(".env").read_bytes(), self.env)
        self.assertTrue(self.root.joinpath("scripts/old.json").is_file())
        self.assertFalse(self.root.joinpath("scripts/new.json").exists())
        self.assertEqual(self.root.joinpath("running").read_text(), "previous release\n")
        self.assertIn("--force-recreate --wait --wait-timeout 120 api web",
                      self.root.joinpath("docker.log").read_text())
        self.assertFalse(any(path.is_dir() for path in self.root.glob(".deploy-*")))

    def test_first_deploy_failure_removes_only_app_containers(self):
        self.root.joinpath(".env").write_bytes(b"DOMAIN=server.example\n")
        self.root.joinpath("scripts/old.json").unlink()
        self.root.joinpath("scripts").rmdir()
        self.root.joinpath("fail-compose").touch()
        with self.assertRaisesRegex(ValueError, "docker compose .* up"):
            self.deploy(self.root, COMMAND, io.BytesIO(bundle()))
        self.assertEqual(self.root.joinpath(".env").read_bytes(), b"DOMAIN=server.example\n")
        self.assertFalse(self.root.joinpath("scripts").exists())
        self.assertFalse(self.root.joinpath("running").exists())
        self.assertIn("rm --stop --force api web", self.root.joinpath("docker.log").read_text())
        self.assertFalse(any(path.is_dir() for path in self.root.glob(".deploy-*")))

    def test_prior_tag_without_local_images_cannot_be_restarted(self):
        self.root.joinpath("missing-images").touch()
        self.root.joinpath("fail-compose").touch()
        with self.assertRaisesRegex(ValueError, "docker compose .* up"):
            self.deploy(self.root, COMMAND, io.BytesIO(bundle()))
        self.assertTrue(self.root.joinpath("scripts/old.json").is_file())
        self.assertEqual(self.root.joinpath(".env").read_bytes(), self.env)
        self.assertFalse(self.root.joinpath("running").exists())

    def check_disconnect_rolls_back(self, *, hangup=False, silent=False, reason):
        # Run the real entry point from a second installation path with a fake Docker and home.
        installed = self.root.parent / "bin" / "live-talk-deploy"
        installed.parent.mkdir()
        shutil.copyfile(DEPLOY_SCRIPT, installed)
        launcher = """
import runpy
import sys
from types import SimpleNamespace
main = runpy.run_path(sys.argv[1])["main"]
main.__globals__.update(DOCKER=sys.argv[2], pwd=SimpleNamespace(
    getpwuid=lambda uid: SimpleNamespace(pw_dir=sys.argv[3])))
sys.exit(main())
"""
        log = self.root / ".deploy-rollback.log"
        log.write_text("obsolete diagnostic\n")
        self.root.joinpath("disconnect").touch()
        if silent:
            self.root.joinpath("silent-compose").touch()
        with tempfile.TemporaryFile() as upload:
            upload.write(bundle())
            upload.seek(0)
            with subprocess.Popen(
                [sys.executable, "-c", launcher, str(installed), str(self.root / "docker"),
                 str(self.root.parent)],
                cwd=installed.parent, stdin=upload, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                start_new_session=True, env=os.environ | {"SSH_ORIGINAL_COMMAND": COMMAND},
            ) as process:
                try:
                    output = b""
                    while b"compose waiting\n" not in output:
                        self.assertTrue(select.select([process.stdout], [], [], 5)[0], output)
                        chunk = os.read(process.stdout.fileno(), 4096)
                        self.assertTrue(chunk, output)
                        output += chunk
                    process.stdout.close()
                    if hangup:
                        os.killpg(process.pid, signal.SIGHUP)
                    else:
                        self.root.joinpath("continue-compose").touch()
                    self.assertEqual(process.wait(timeout=5), 1)
                finally:
                    if process.poll() is None:
                        os.killpg(process.pid, signal.SIGKILL)
        self.assertEqual(self.root.joinpath(".env").read_bytes(), self.env)
        self.assertTrue(self.root.joinpath("scripts/old.json").is_file())
        self.assertEqual(self.root.joinpath("running").read_text(), "previous release\n")
        diagnostic = log.read_text()
        self.assertEqual(log.stat().st_mode & 0o777, 0o600)
        self.assertIn(reason, diagnostic)
        self.assertIn("recovery stdout", diagnostic)
        self.assertIn("recovery stderr", diagnostic)
        self.assertIn("Rollback complete", diagnostic)
        self.assertNotIn("obsolete diagnostic", diagnostic)
        self.assertFalse(any(path.is_dir() for path in self.root.glob(".deploy-*")))

    def test_rolls_back_on_hangup(self):
        self.check_disconnect_rolls_back(hangup=True, reason="SIGHUP")

    def test_rolls_back_on_docker_sigpipe(self):
        self.check_disconnect_rolls_back(reason="exit -13")

    def test_rolls_back_on_failed_progress_write(self):
        self.check_disconnect_rolls_back(silent=True, reason="Broken pipe")

    def test_same_sha_rolls_back_original_tags(self):
        self.root.joinpath(".env").write_bytes(f"IMAGE_TAG={SHA}\n".encode())
        self.root.joinpath("same-tag").touch()
        self.root.joinpath("fail-compose").touch()
        with self.assertRaisesRegex(ValueError, "docker compose .* up"):
            self.deploy(self.root, COMMAND, io.BytesIO(bundle()))
        log = self.root.joinpath("docker.log").read_text()
        for tag in TAGS:
            repo = tag.split(":")[0]
            self.assertRegex(log, rf"image tag {tag} {repo}:deploy-backup-")
            self.assertRegex(log, rf"image tag {repo}:deploy-backup-\S+ {tag}")
            self.assertRegex(log, rf"image rm --no-prune {repo}:deploy-backup-")
            self.assertRegex(log, rf"image rm --no-prune {repo}:deploy-discard-")
        self.assertEqual(self.root.joinpath("running").read_text(), "previous release\n")

    def test_cleanup_removes_only_backups_of_overwritten_tags(self):
        self.root.joinpath("same-tag").touch()
        self.deploy(self.root, COMMAND, io.BytesIO(bundle()))
        log = self.root.joinpath("docker.log").read_text()
        for repo in (tag.split(":")[0] for tag in TAGS):
            self.assertRegex(log, rf"image rm --no-prune {repo}:deploy-backup-")
        self.assertNotIn("image prune", log)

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
