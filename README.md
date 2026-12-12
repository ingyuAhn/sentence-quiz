# 문장 퀴즈

서버 없이 돌아가는 영어 문법 퀴즈 (문장 배열 · 빈칸 채우기). GitHub Pages로 무료 배포.

## 구조
```
index.html  style.css  app.js     # 웹 앱 (빌드 없음)
data/index.json                   # 문제 묶음 목록 + 버전
data/*.json                       # 주제별 문장 묶음
tools/validate.mjs                # 데이터 검증
```

문장 1개 → 문장 배열 1문제 + 빈칸 문제(blanks 개수만큼) 자동 생성.
진도·오답노트는 브라우저 localStorage에 저장.

## 문장 추가
1. `data/`에 묶음 파일 추가 (형식은 기존 파일 참고), `data/index.json`의 `packs`에 파일명 추가, `version` 갱신
2. `node tools/validate.mjs` 로 오류 없는지 확인
3. 커밋 & 푸시 → Pages 자동 재배포

## 로컬 실행
```
python -m http.server 8765
```
→ http://localhost:8765 (파일을 더블클릭으로 열면 데이터 로딩이 막혀서 서버로 열어야 함)

## GitHub Pages 배포
1. GitHub에 public 저장소 만들고 이 폴더 전체 푸시
2. 저장소 Settings → Pages → Source: `Deploy from a branch`, Branch: `main` / `(root)`
3. 1~2분 뒤 `https://<아이디>.github.io/<저장소명>/` 에서 접속
