# 화면 목업

`*.dc.html`은 디자인 캔버스에서 내보낸 원본입니다. 전용 런타임이 없으면 브라우저에서 그대로 렌더링되지 않으므로,
구현할 때 마크업, 인라인 스타일, `<helmet>`의 CSS, 스크립트의 상태 로직을 읽어 참고합니다.

원본 캔버스: https://claude.ai/artifact/1EqijSuKGQ6hoJfcMHLkhm (작성자 계정 전용)

| 화면 | 파일 | 단계 |
|---|---|---|
| 로그인 | Login | 3 |
| 통합 대시보드 | Main, MainMobile | 4 |
| 실시간 모니터링 | Realtime, RealtimeCustomer, RealtimeTablet, RealtimeMobile | 5 |
| 발전소 모니터링 | Plant | 6 |
| 알람/제어 이력 | History | 7 |
| 발전소 제어 | Control, ControlTablet, ControlMobile | 8 |
| IV 스캔·기동정지 | IVScan | 9 |
| 설비 포인트, RTU | Points, Rtu | 10 |
| MLPE 정보 | Mlpe | 11 |
| 발전소 관리 | PlantAdmin | 12 |
| 마이페이지, 시스템 관리(시뮬레이터 탭) | MyPage, System | 13 |

`*Light`, `*Mobile`, `*Tablet`, `RealtimeCustomer`는 같은 화면을 속성만 바꿔 불러오는 파일입니다.
화면 배치와 크기는 `canvas.json`에 있습니다.

## 색상 토큰

| 변수 | 다크 | 화이트 | 용도 |
|---|---|---|---|
| --bg | #101120 | #eef0f6 | 배경 |
| --sf | #181a2d | #ffffff | 카드 |
| --sf2 | #222540 | #f3f4fa | 입력, 보조 면 |
| --ln | #3d4166 | #c3c8dc | 경계선 |
| --tx | #eff0f8 | #161a2b | 본문 |
| --mu | #b7bbd4 | #3b415a | 보조 글자 |
| --ac | #a5b4fc | #4338ca | 강조 |
| --onac | #14152b | #ffffff | 강조 위 글자 |
| --ok | #4fd1a0 | #087048 | 정상 |
| --wa | #f0b94f | #9a5200 | 경고 |
| --cr | #ff8a82 | #bd1f18 | 긴급 |
| --old | #b4becb | #4e596a | 통신 비정상(OLD) |
| --bar | #818cf8 | #4f46e5 | 차트 막대 |
| --s4 | #5cd0e6 | #0e7490 | 차트 보조 |
| --nav | #0b0c18 | #1e1b4b | 메뉴 배경 |
| --navtx | #ffffff | #ffffff | 메뉴 글자 |
| --navmu | #b7bbd4 | #c7c9ea | 메뉴 보조 글자 |
| --navon | #2b2e57 | #38357a | 선택 메뉴 |

글꼴은 IBM Plex Sans KR, 본문 13px, 숫자는 tabular-nums.
