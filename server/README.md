# LabFlow 서버 사용 가이드

## 구조

```
C:\dev\lab_handover\
├── lab-handover.html       ← 프론트엔드 (수정 완료)
└── server\
    ├── server.js           ← Node.js 서버
    ├── api-client.js       ← 프론트 API 클라이언트 (참고용)
    ├── package.json
    ├── start.bat           ← 서버 시작 스크립트
    └── labflow.db          ← SQLite DB (첫 실행 시 자동 생성)
```

## 1. 사전 준비 (최초 1회)

1. [Node.js LTS](https://nodejs.org) 설치
2. 윈도우 방화벽에서 **3001 포트** 허용
   - 제어판 → Windows Defender 방화벽 → 고급 설정
   - 인바운드 규칙 → 새 규칙 → 포트 → TCP 3001 → 허용

## 2. 서버 시작

```
C:\dev\lab_handover\server\start.bat 더블클릭
```

또는 명령 프롬프트에서:
```cmd
cd C:\dev\lab_handover\server
npm install    (최초 1회)
node server.js
```

시작 화면 예시:
```
========================================
  🔬 LabFlow 서버 시작됨
========================================
  로컬:    http://localhost:3001
  네트워크: http://192.168.1.100:3001

  위 주소를 검사실 PC 브라우저에서 열면 됩니다.
```

## 3. 각 PC에서 접속

서버를 실행한 PC의 **IP 주소**를 확인한 후,
검사실의 모든 PC 브라우저에서:

```
http://192.168.1.100:3001
```

> IP 확인: 서버 PC에서 `ipconfig` 실행 → IPv4 주소

## 4. 동시 수정 충돌 방지 방식

- 각 레코드마다 **버전 번호**가 있습니다
- A가 수정하는 동안 B도 같은 레코드를 수정하면 → 나중에 저장하는 쪽에 **"다른 사용자가 먼저 수정했습니다"** 알림
- 최신 내용을 확인 후 다시 저장하면 됩니다
- **데이터는 절대 유실되지 않습니다**

## 5. 데이터 백업

```
C:\dev\lab_handover\server\labflow.db
```
이 파일을 주기적으로 복사해두면 백업 완료.

## 6. 주의사항

- 서버 PC는 근무 중 **켜져 있어야** 합니다
- 서버가 꺼져 있어도 각 PC에서 `lab-handover.html`을 직접 열면 **로컬 모드**로 동작합니다
  (단, 이 경우 다른 PC와 데이터가 공유되지 않습니다)
- 서버 모드 전환은 추후 `lab-handover.html`에 통합 예정입니다
