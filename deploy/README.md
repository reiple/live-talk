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
