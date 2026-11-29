# Guia: Alimentando o Site com Planilha Privada no Google Drive

Este guia configura sua **planilha privada no Google Drive** como o painel oficial de edição do **Código Verde**. A planilha permanece restrita a você e aos administradores; o site lê apenas os dados públicos consolidados via Google Apps Script (100% gratuito).

---

## Passo 1 — Criar a planilha privada e popular em 1 clique
1. No seu Google Drive, crie uma nova planilha (ex.: `Código Verde — Painel Oficial`) e mantenha o compartilhamento como **Restrito** (ou compartilhe apenas com os administradores do time).
2. No menu superior da planilha, clique em **Extensões → Apps Script**.
3. Apague o código inicial e cole todo o conteúdo do arquivo [`Code.gs`](./Code.gs). Clique em **Salvar** (Ctrl+S).
4. Na barra superior do editor do Apps Script, selecione a função **`setupEPopular2026`** e clique em **Executar**.
   - Na primeira vez, o Google pedirá permissão para o seu próprio script editar a sua planilha (*Revisar permissões → Avançado → Acessar projeto → Permitir*).
   - Em ~2 segundos, o script cria e formata automaticamente as **5 abas** (`Config`, `Jogos`, `Elenco`, `Awards_Categorias` e `Votos_Awards`) já preenchidas com os 35 jogos e 20 artilheiros de 2026!

*(Opcional: se preferir importar manualmente, os arquivos CSV equivalentes também estão na pasta `google-sheets/templates/`.)*

---

## Passo 2 — Publicar a API somente-leitura (mantendo a planilha privada)
1. No editor do Apps Script, clique em **Implantar → Nova implantação**.
2. Em **Selecionar tipo**, escolha **App da Web**.
3. Configure exatamente assim:
   - **Descrição:** `API Código Verde`
   - **Executar como:** `Eu` *(seu e-mail)*
   - **Quem pode acessar:** `Qualquer pessoa` *(isso libera somente a resposta JSON do script — ninguém consegue abrir ou ver sua planilha!)*
4. Clique em **Implantar** e copie a **URL do App da Web** gerada (`https://script.google.com/macros/s/.../exec`).

---

## Passo 3 — Conectar a URL no site
Você tem duas opções:
- **Para testar na hora (sem mexer em código):** abra o site, clique em **Gerenciar Dados (Admin)** no rodapé, cole a URL do Apps Script no bloco **Conexão com Planilha Privada (Google Sheets)** e clique em **Conectar e Sincronizar**.
- **Para deixar fixo para todo o elenco (em produção):** cole a URL no campo `"sheetsApiUrl"` dentro de `data/seasons.json` e publique o site.

---

## Dia a dia: Como editar jogos, jogadores e fotos

### Adicionar um jogo novo
Abra a aba **`Jogos`** e adicione uma nova linha no final:
| season | id | comp | gf | ga | opp | pen_cv | pen_opp |
|---|---|---|---|---|---|---|---|
| 2026 | 36 | TTA | 2 | 1 | Novo Adversário | | |

Se tiver disputa de pênaltis, preencha `pen_cv` e `pen_opp`. Ao recarregar o site, todos os KPIs, gráficos, recordes e slides do Wrapped se recalculam automaticamente!

### Adicionar fotos e dados do elenco
Abra a aba **`Elenco`**:
- Preencha `pos` (ex.: `ATA`, `MEI`, `ZAG`, `GOL`), `games`, `goals` e `assists`.
- Adicione goleiros e jogadores sem gol com `goals = 0`.
- **Para a coluna `photo`:**
  - **Opção 1 (mais recomendada para PNG sem restrição):** suba as fotos na pasta `assets/players/` do site e escreva `assets/players/davi.jpg`.
  - **Opção 2 (direto do Google Drive):** suba a foto numa pasta do Google Drive com visualização *"Qualquer pessoa com o link"* e cole o link normal do Drive na coluna `photo` — o `Code.gs` converte automaticamente para URL direta de imagem!

### Abrir a Temporada 2027
Basta adicionar linhas com `season = 2027` nas abas `Jogos`, `Elenco` e `Awards_Categorias` (e atualizar `defaultSeason` na aba `Config` quando quiser que 2027 vire a temporada principal). O seletor no topo do site mostra 2027 e 2026 automaticamente!

### Votos online do CV Awards (Bônus)
Quando a URL do Apps Script está conectada, o botão **Enviar Online** aparece automaticamente na aba **CV Awards → 1. Votação**, gravando cada voto direto na aba privada **`Votos_Awards`** da sua planilha.
