# Código Verde — Central Histórica (`CV 2026 — Além dos Números`)

Retrospectiva interativa oficial do **Código Verde**, estruturada como site estático leve (HTML + CSS + JS puros + dados em JSON), pronta para evoluir temporada após temporada (2026, 2027, 2028…) e ser publicada gratuitamente na **Vercel**, **Netlify** ou **GitHub Pages**.

## Estrutura do Projeto

```text
cv-2026/
├── index.html                  # Página principal (SPA leve com 5 abas + PWA)
├── manifest.webmanifest        # Manifesto PWA ("Adicionar à Tela Inicial")
├── styles/main.css             # Design system ancorado nas cores do escudo oficial
├── js/
│   ├── data-loader.js          # Carregador multi-temporada + motor de estatísticas + importador CSV
│   ├── data-2026.js            # Fallback offline para abertura direta via file://
│   ├── card-exporter.js        # Exportador PNG nativo em Canvas (Cards 1080×1440 e Stories 1080×1920)
│   └── app.js                  # Lógica de navegação, gráficos, Wrapped, Cards, Awards e Admin JSON
├── data/
│   ├── seasons.json            # Índice das temporadas disponíveis na Central Histórica
│   └── 2026.json               # Dados completos da Temporada 2026 (jogos, elenco, fotos, awards)
├── assets/
│   ├── escudo-cv.png           # Escudo oficial do Código Verde
│   └── players/                # Pasta para as fotos oficiais dos jogadores (ex: davi.jpg)
├── vercel.json                 # Configuração de deploy na Vercel
├── netlify.toml                # Configuração de deploy na Netlify
└── .github/workflows/deploy-pages.yml  # Deploy automático no GitHub Pages
```

## Como atualizar jogos, fotos e dados do elenco

### Opção Principal — Planilha Privada no Google Drive (Ao Vivo)
Use uma planilha **100% privada** no Google Drive como painel de edição (jogos, elenco, fotos e votos online do CV Awards):
- Siga o passo a passo em [`google-sheets/GUIA_GOOGLE_SHEETS.md`](./google-sheets/GUIA_GOOGLE_SHEETS.md) usando [`google-sheets/Code.gs`](./google-sheets/Code.gs) (cria e preenche automaticamente as 5 abas em 1 clique).
- Cole a URL gerada em `data/seasons.json` (`"sheetsApiUrl"`) ou teste diretamente pelo botão **Gerenciar Dados (Admin)** no rodapé do site.

### Opção Alternativa — Pelo painel "Gerenciar Dados" (CSV / JSON)
1. Abra o site e clique em **Gerenciar Dados** (no rodapé ou na aba **Artilharia & Cards**).
2. Cole ou importe um **CSV** vindo do Excel/Google Sheets no formato:
   ```csv
   Nome,Posicao,Jogos,Gols,Assistencias
   Davi,ATA,32,18,7
   Peixinho,ATA,30,15,5
   Murilo,GOL,28,0,0
   ```
   *(Aceita `,` ou `;` automaticamente e faz merge sem perder os gols oficiais já registrados.)*
3. Clique em **Baixar JSON da Temporada** e substitua o arquivo `data/2026.json` no repositório.
4. Salve as fotos dos jogadores em `assets/players/<id>.jpg` (ex.: `assets/players/davi.jpg`) e preencha o campo `"photo": "assets/players/davi.jpg"` no JSON.

### Opção B — Editando `data/2026.json` diretamente
Todos os KPIs, gráficos, filtros de competição, recordes e slides do **CV Wrapped** são calculados automaticamente a partir dos arrays `matches` e `squad` de `data/2026.json`.

## Como adicionar a Temporada 2027 (e futuras)
1. Crie `data/2027.json` seguindo o mesmo formato de `data/2026.json`.
2. Adicione a entrada de `2027` em `data/seasons.json` (e atualize `"defaultSeason": 2027` se desejar).
3. O seletor de temporada no cabeçalho exibirá automaticamente **2027** e **2026**.

## Como usar o CV Awards (Votação, Apuração e Revelação)
- **1. Votação:** os jogadores preenchem seus votos e clicam em **Abrir no WhatsApp** (ou **Copiar Cédula**) para enviar no grupo. Se quiserem receber votos online automaticamente (ex.: Google Apps Script ou Supabase), basta preencher `"awardsWebhookUrl"` em `data/2026.json`.
- **2. Apuração:** na aba **Apuração**, cole todas as cédulas enviadas no grupo de uma só vez e clique em **Apurar Votos** — o sistema ignora duplicados do mesmo votante e gera o ranking percentual.
- **3. Revelação & Pódio:** na confraternização, projete a aba **Revelação & Pódio**, abra cada envelope com confete e baixe o **Card do Vencedor em PNG (`1080×1350`)** para postar no Instagram e WhatsApp.

## Como publicar gratuitamente (link único para o WhatsApp)

### Vercel (mais rápido)
1. Suba a pasta `cv-2026` para um repositório no GitHub (ou arraste na Vercel CLI com `npx vercel`).
2. Importe o repositório em [vercel.com](https://vercel.com) — sem comando de build, pasta raiz `.`.
3. O `vercel.json` já configura URLs limpas e cache otimizado.

### Netlify
1. Arraste a pasta `cv-2026` no [app.netlify.com/drop](https://app.netlify.com/drop) ou conecte o repositório GitHub.
2. O `netlify.toml` já está configurado.

### GitHub Pages
1. Suba o projeto para um repositório no GitHub na branch `main`.
2. Em **Settings → Pages → Build and deployment**, escolha **GitHub Actions**.
3. O workflow `.github/workflows/deploy-pages.yml` publica automaticamente a cada push.
