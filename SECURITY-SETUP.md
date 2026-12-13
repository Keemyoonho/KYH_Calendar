# 본인 전용 접근 설정

현재 서버는 사용자가 게시한 전체 접근 차단 규칙을 유지합니다. 이 파일은 서버 설정을 자동 변경하지 않습니다.

1. Firebase Authentication에서 Google 제공업체를 활성화하고 지원 이메일을 선택합니다.
2. Authentication 설정의 승인된 도메인에 `keemyoonho.github.io`를 추가합니다. 경로와 https는 넣지 않습니다.
3. 사이트에서 본인 Google 계정으로 로그인하고 화면에 표시되는 Firebase UID를 확인합니다.
4. 확인한 UID를 `js/security.js`의 OWNER_UID에 지정하여 배포합니다. 빈 값이면 누구에게도 접근을 허용하지 않습니다.
5. Realtime Database 규칙을 아래처럼 본인 UID로만 허용합니다. 예시 문자열을 실제 확인한 UID로 바꾸어야 합니다. `auth != null`만으로 허용하거나 true로 열지 않습니다.

```json
{
  "rules": {
    ".read": false,
    ".write": false,
    "calendar": {
      ".read": "auth != null && auth.uid === 'REPLACE_WITH_OWNER_UID'",
      ".write": "auth != null && auth.uid === 'REPLACE_WITH_OWNER_UID'"
    }
  }
}
```

6. 규칙 플레이그라운드에서 미인증/다른 UID 읽기·쓰기 거부, 본인 UID 허용을 확인합니다. 실제 기록에 쓰기 테스트를 하지 않습니다.
7. 본인 계정으로 기존 서버 기록을 읽을 수 있는지 확인합니다. 로그인만 성공하고 규칙이 차단되어 있으면 화면은 잠겨 있고 로컬 기록을 서버에 업로드하지 않습니다.

클라이언트 UID 검사는 사용 편의를 위한 것이며, 실제 보안 경계는 Firebase 규칙입니다. UID는 비밀번호가 아니지만 비밀번호·토큰·서비스 계정 키는 공유하지 않습니다.

기존 calendar 아래의 기록을 그대로 사용합니다. 학업 집중 기록은 studySessions, 바로가기는 quickLinks, 메모는 noteLibrary, 이미지 첨부는 noteImages 아래에 저장합니다. 이미지가 포함된 이전 메모는 다음 편집 저장 시 첨부를 분리합니다. 새로운 공개 읽기 권한은 필요하지 않습니다.

전송 대기 중인 변경, 메모 초안, 실행 중인 타이머는 해당 기기에 남습니다. 서버 저장이 끝나기 전에 브라우저 데이터를 지우면 전송하지 못한 내용이 사라질 수 있습니다. 백업에는 개인 기록이 포함되므로 안전하게 보관하세요.
