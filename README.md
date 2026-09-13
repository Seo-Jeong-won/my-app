# my-app

Cloudflare Pages 배포를 염두에 둔 가장 기본적인 정적 웹 앱입니다.

화면에는 다음 문구를 표시합니다.

- 제목: **Hello World!**
- 본문: **I'm Jae Seung Lee**

## 프로젝트 구조

```text
my-app/
├── index.html   # 화면의 내용과 문서 구조
├── styles.css   # 색상, 글꼴, 배치, 반응형 디자인
└── README.md    # 실행 및 배포 방법
```

JavaScript 프레임워크나 외부 패키지를 사용하지 않습니다. 브라우저가
`index.html`을 읽고, 연결된 `styles.css`를 적용해 화면을 그립니다. 따라서
의존성 설치나 별도의 빌드 과정이 필요하지 않습니다.

## 로컬에서 확인하기

파일을 직접 열어도 되지만, 실제 웹 서버 환경과 비슷하게 확인하려면 프로젝트
폴더에서 다음 명령을 실행합니다.

```powershell
python -m http.server 8000
```

브라우저에서 <http://localhost:8000>을 열면 앱을 확인할 수 있습니다. 서버를
종료하려면 터미널에서 `Ctrl+C`를 누릅니다.

## 내용 변경하기

- 제목과 본문은 `index.html`의 `<h1>`과 `<p>`에서 변경합니다.
- 색상과 간격은 `styles.css` 상단의 `:root` 변수에서 변경합니다.
- 전체 배치와 반응형 디자인은 `styles.css`의 `.page`, `.card`, `h1`, `p`
  규칙에서 관리합니다.

코드에는 각 부분의 역할을 설명하는 주석이 포함되어 있습니다.

## Cloudflare Pages로 배포하기

GitHub에 코드를 올린 다음 Cloudflare 대시보드에서 **Workers & Pages**를 열고
Pages 프로젝트에 `Seo-Jeong-won/my-app` 저장소를 연결합니다.

기본 설정은 다음과 같습니다.

| 설정 | 값 |
| --- | --- |
| Framework preset | `None` |
| Build command | `exit 0` |
| Build output directory | `.` |
| Root directory | 비워 둠 |

이 앱은 저장소 최상위에 `index.html`이 있으므로 별도 빌드 없이 정적 파일을
그대로 배포할 수 있습니다. 이후 GitHub의 연결된 브랜치에 변경 사항을 푸시하면
Cloudflare Pages가 새 버전을 자동으로 배포합니다.

## 현재 상태

앱 소스는 이 GitHub 저장소에서 관리합니다. Cloudflare Pages 배포는 아직
진행하지 않았습니다.
