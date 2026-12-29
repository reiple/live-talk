# 배포 SSH 키 제한

이 변경을 `main`에 병합하면 배포가 시작된다. 아래 서버 설치를 먼저 끝낸다.

## 설치 순서

1. 서버 관리자 세션을 열어 둔다. 신뢰할 수 있는 체크아웃에서 강제 명령을 설치한다. 서버에는 Linux, Python 3.10 이상(`/usr/bin/python3`), Docker CLI(`/usr/bin/docker`), `up --wait`와 `config --no-interpolate --environment`를 지원하는 Compose 플러그인이 필요하다.

   ```sh
   sudo install -o root -g root -m 0755 deploy/server/live-talk-deploy /usr/local/sbin/live-talk-deploy
   ```

   기존 Windows 체크아웃에 CRLF가 남아 있으면 저장소를 새로 복제하거나 Git Bash에서 `git show <커밋>:<파일>`의 출력을 파일로 저장해 설치한다.

2. 배포 계정의 `~/live-talk`에 저장소의 `deploy/docker-compose.yml`을 설치한다. 파일 바이트가 Actions의 체크아웃과 일치해야 한다. Git은 Windows를 포함한 체크아웃에서 `deploy/`의 줄바꿈을 LF로 유지한다. 기존 `~/live-talk/.env`의 `DOMAIN`과 서버에서 넣은 값은 보존한다. 현재 Compose는 별도로 운영하는 Caddy와 기존 `edge` 네트워크를 사용한다. Compose를 바꾸는 PR도 병합 전에 서버 관리자가 새 파일을 설치한다. 배포 중에는 서버 설정 파일 교체를 피한다.
3. `~/.ssh/authorized_keys`를 백업한다. 배포 키에 해당하는 줄을 다음 형식으로 **교체**한다. `<공개 키>`에는 키 타입부터 시작하는 공개 키 한 줄을 넣는다. 같은 키의 제한 없는 항목이 남아 있으면 제거한다.

   ```text
   restrict,command="/usr/local/sbin/live-talk-deploy" <공개 키>
   ```

4. 배포 키로 `ssh -T <서버> true`를 한 번 실행해 강제 명령의 거부 메시지와 실패 종료를 확인한다. 관리자 접속은 별도 키로 확인한다. 그다음 PR을 병합한다. 첫 배포 로그에서 Compose가 정상 기동하고 기다리기를 마쳤는지 확인한다.

CI는 SSH 연결 한 번으로 최대 512 MiB의 tar를 전송한다. 서버는 Compose 파일의 SHA-256을 대조하고 해당 커밋의 앱 이미지 두 태그와 `scripts/*.json`만 반영한다. 서버의 `.env` 끝에 적용된 `IMAGE_TAG`를 기록한다. API는 바뀐 디렉터리를 다시 마운트하도록 재생성한다. 정리는 오래된 앱 태그와 같은 SHA를 재배포할 때 만든 앱 이미지의 임시 태그에 한정한다.

## 되돌리기

1. 관리자 세션에서 원래 `authorized_keys` 항목을 복원한다. 장기 보관한 키가 유출된 경우 폐기하고 새 키로 교체한다.
2. 배포 방식 변경 커밋을 되돌리는 PR을 병합한다. 그 병합에서 예전 워크플로가 실행되므로 서버 키 설정을 먼저 복원한다. `/usr/local/sbin/live-talk-deploy`는 더 이상 해당 키에 연결되어 있지 않으면 삭제할 수 있다.
3. Compose 기동이 실패하거나 기동 중 SSH 연결이 끊기면 이전 스크립트 디렉터리와 이미지 태그를 복원한다. 이전 태그의 이미지 두 개가 서버에 있으면 기존 `.env`로 API와 웹을 다시 만들고 기동을 확인한다. 이전 이미지가 없으면 실패한 배포에서 만든 API와 웹 컨테이너를 제거한다. 가장 최근의 배포 실패 원인과 복귀 결과는 서버의 `~/live-talk/.deploy-rollback.log`에 남는다. 자동 복귀가 실패하면 관리자는 기존 설정과 이미지 상태를 확인한 뒤 Compose를 다시 적용한다.

배포 키는 두 앱 컨테이너의 실행 코드를 교체할 수 있다. 키나 CI가 유출되면 앱에 전달되는 비밀값과 가용성이 영향을 받을 수 있다. 웹 컨테이너는 공유 `edge` 네트워크의 Caddy와 다른 서비스에 접근할 수 있다. 수신 tar와 검증 후 이미지 tar가 임시 공간에 동시에 존재할 수 있다. 압축된 이미지 레이어를 푼 크기와 컨테이너가 실행 중에 쓰는 용량에는 제한이 없어 서버 전체 디스크가 가득 찰 수 있다.

## TTS 터널 키의 유닉스 소켓 전달 제한

[TTS 터널 서비스](tts-tunnel/live-talk-tts-tunnel.service)는 `ssh -R`로 서버의 `~/live-talk/tts-tunnel/tts.sock`을 WSL의 `127.0.0.1:8880`에 연결한다. 키의 `permitopen`과 `permitlisten`은 TCP 전달 대상을 제한한다. 서버에서 `AllowStreamLocalForwarding remote`를 적용하면 역방향 소켓 전달(`-R`)을 유지하면서 Docker 소켓 등 서버 소켓으로 향하는 로컬 전달(`-L`)을 막을 수 있다. [OpenSSH 서버 설정](https://man.openbsd.org/sshd_config#AllowStreamLocalForwarding) · [SSH 역방향 전달](https://man.openbsd.org/ssh#R)

전역 설정은 SSH 로컬 소켓 전달을 사용하는 원격 개발 도구나 별도로 소켓 전달을 구성한 Docker 접속에도 영향을 준다. 표준 Docker CLI의 `ssh://` 컨텍스트는 SSH 원격 명령으로 연결한다. 다른 계정에 로컬 소켓 전달이 필요하면 `Match User`로 터널 계정에만 제한을 적용한다. 계정 단위 제한은 그 계정의 모든 키와 접속에 적용된다. [Docker CLI의 SSH 연결 구현](https://github.com/docker/cli/blob/master/cli/connhelper/connhelper.go)

### 서버 설정 적용

1. 서버 관리자 SSH 세션을 열어 둔다. 아래 자리표시자는 터널 접속의 실제 값으로 바꾼다. `host`는 서버가 인식하는 클라이언트 호스트 이름이고, `laddr`와 `lport`는 서버가 해당 연결을 받은 주소와 포트다.

   ```sh
   tunnel_connection='user=<터널 계정>,addr=<클라이언트 IP>,host=<클라이언트 호스트>,laddr=<서버 수신 IP>,lport=<서버 수신 포트>'
   sudo sshd -T | grep '^allowstreamlocalforwarding '
   sudo sshd -T -C "$tunnel_connection" | grep '^allowstreamlocalforwarding '
   systemctl list-units --type=service --all ssh.service sshd.service
   ```

   `-T`는 전역 값을, `-T -C`는 해당 연결에 적용되는 `Match`까지 반영한 값을 보여 준다. 터널의 접속 조건이 여러 가지면 각각 확인한다. 서비스가 별도 설정 파일(`-f`)이나 옵션(`-o`)으로 실행 중이면 검증에도 같은 인수를 사용한다. [OpenSSH 서버 검증 옵션](https://man.openbsd.org/sshd#C)

2. `/etc/ssh/sshd_config`와 `Include` 지시문을 확인한다. `sshd_config.d/*.conf`는 `Include`가 위치한 곳에서 파일 이름순으로 읽으며, 전역 값은 먼저 읽은 값이 적용된다. 기존 유효 항목을 수정하거나, 전역 값이 없으면 전역 영역의 첫 `Match` 앞에 추가한다. 접속에 적용되는 `Match` 값은 전역 값을 덮어쓴다. 해당 키워드를 지정한 `Match` 블록이 여러 개 일치하면 처음 일치한 블록의 값이 우선한다. [OpenSSH Include](https://man.openbsd.org/sshd_config#Include) · [OpenSSH Match](https://man.openbsd.org/sshd_config#Match)

   ```sh
   ssh_config=/etc/ssh/sshd_config  # 기존 Include 파일을 수정한다면 그 경로로 바꾼다.
   ssh_unit=ssh.service            # 1단계에서 확인한 활성 서비스 이름을 쓴다.
   backup=$(sudo mktemp /root/sshd-config.tts.XXXXXX) &&
     sudo cp -p -- "$ssh_config" "$backup" &&
     sudoedit "$ssh_config"
   ```

   편집기에서 아래 설정을 넣는다. 계정에만 적용하는 경우 해당 `Match User` 블록에 넣는다.

   ```text
   AllowStreamLocalForwarding remote
   ```

3. 문법 검사가 성공하고 터널 접속의 적용 값이 `allowstreamlocalforwarding remote`인지 확인한다. 두 조건을 충족하면 기존 관리자 세션을 유지한 채 SSH 설정을 다시 불러온다.

   ```sh
   sudo sshd -t
   sudo sshd -T -C "$tunnel_connection" | grep '^allowstreamlocalforwarding '
   sudo systemctl reload "$ssh_unit"
   ```

4. 별도 터미널에서 일반 관리자 키로 새 SSH 연결을 연다. `admin_target`에는 평소 관리자 SSH 접속 대상을 넣는다. 기존 연결 재사용을 끈 상태로 `ssh -o ControlPath=none "$admin_target"`을 실행한다.
5. TTS를 실행하는 WSL에서 터널을 다시 연결한다. `live_talk_url`에는 끝의 슬래시를 뺀 웹 서비스 주소를 넣는다.

   ```sh
   systemctl --user restart live-talk-tts-tunnel
   systemctl --user is-active live-talk-tts-tunnel
   journalctl --user -u live-talk-tts-tunnel -n 30 --no-pager
   curl --fail --show-error "$live_talk_url/api/tts/health"
   ```

   `active` 상태와 로그를 확인한다. 상태 API가 HTTP 200과 `"ok":true`를 반환하면 브라우저에서 캐릭터 음성을 켜고 짧은 대사가 실제로 재생되는지 확인한다.

6. 새 관리자 세션에서 1단계의 `tunnel_connection`을 다시 지정하고 `sudo sshd -T -C "$tunnel_connection" | grep '^allowstreamlocalforwarding '`으로 `remote`를 재확인한다. 이 값은 새 연결의 로컬 소켓 전달을 거부하므로 Docker 소켓에 접속하지 않고 차단 정책을 확인할 수 있다. reload 전에 성립한 연결에는 이전 정책이 적용되므로 해당 터널 키로 맺은 연결이 남아 있다면 종료한다.

### 서버 설정 되돌리기

유지해 둔 관리자 세션에서 수정한 파일을 복원한다. 문법 검사가 성공하면 reload한다. 새 관리자 SSH 연결을 확인한 뒤 WSL 터널을 다시 연결해 TTS를 확인한다.

```sh
sudo cp -p -- "$backup" "$ssh_config" &&
  sudo sshd -t &&
  sudo systemctl reload "$ssh_unit"
```

후속으로 Docker 그룹에 속하지 않고 Docker 소켓 접근 권한이 없는 터널 전용 계정으로 분리한다.
