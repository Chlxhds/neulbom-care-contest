# 늘봄 병원 예약 앱 비교

`/contest`는 계정 없이 방문할 수 있는 늘봄 케어 동행 공모전 페이지입니다. 한국의 비대면 진료 및 병원 예약 앱 카테고리에서 상위 10개 브랜드의 주간 종합 순위를 표시하고, 선택한 질문에서 두 브랜드가 AI 서비스별로 몇 개 응답에 언급됐는지 비교합니다. 화면의 **출처 GenRank.com** 링크로 원본 카테고리를 열 수 있습니다.

## 실행

1. [GenRank.com API 키 페이지](https://www.genrank.com/api-key)에서 참가 계정의 키를 확인합니다.
2. 로컬 `.env` 또는 Render의 Environment에 `GENRANK_API_KEY`를 서버 환경변수로 설정합니다. 저장소나 브라우저 코드에 키를 넣지 않습니다.
3. 로컬에서 `pnpm install`, `pnpm db:generate`, `pnpm dev`를 실행하고 `/contest`를 엽니다. 배포 환경에서는 기존 Render 시작 명령을 그대로 사용합니다.

## 체험

1. **진료 예약·접수** 질문에서 앱 두 개를 골라 비교합니다.
2. **아이 소아과 접수**로 바꾸고 같은 두 앱의 언급 응답 수를 비교합니다.
3. AI 서비스별 결과와 이번 주 종합 순위를 확인하고, 출처 링크를 열어 원본을 확인합니다.

서버가 `/categories/{key}/rankings`, `/categories/{key}/questions`, `/questions/results`를 `language=ko`로 조회합니다. 질문별 표는 각 측정 주차의 성공 응답에서 같은 브랜드를 응답당 한 번만 셉니다. 종합 순위와 점수는 GenRank 응답 값을 표시합니다. 질문을 바꾸거나 앱을 다시 선택해도 API를 추가 호출하지 않습니다. [GenRank API 문서](https://www.genrank.com/data/api)
