# Cat Analytics Brasil

Painel público de risco catastrófico no Brasil: desastres naturais (S2iD), sinistros de seguro (SUSEP), clima (NASA POWER), perfil de cedentes e burning cost de layers XL. Site estático: funciona no computador e no celular, pode ser instalado na tela inicial e não precisa de servidor.

```
site/                  o site publicado (HTML, CSS, JS e os dados em site/data/*.csv)
pipeline/              scripts Python que baixam as fontes e geram os CSVs
.github/workflows/     atualização mensal automática e publicação no GitHub Pages
```

## Publicar no GitHub Pages (uma vez, ~10 minutos)

1. Crie uma conta em github.com, se ainda não tiver.
2. Crie um repositório novo e **público** (ex.: `cat-analytics-brasil`). No plano gratuito, o Pages só publica repositórios públicos.
3. Envie esta pasta para o repositório. Sem usar terminal: na página do repositório, **Add file → Upload files**, arraste todo o conteúdo desta pasta (incluindo a pasta oculta `.github`) e clique em **Commit changes**. Com terminal:
   ```bash
   git init && git add . && git commit -m "Primeira versão"
   git branch -M main
   git remote add origin https://github.com/SEU-USUARIO/cat-analytics-brasil.git
   git push -u origin main
   ```
4. No repositório: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
5. **Actions → Atualizar dados e publicar → Run workflow** (desmarque "Rodar o pipeline" para a primeira publicação ser rápida: os dados já estão em `site/data`).
6. Em 1–2 minutos o site fica em `https://SEU-USUARIO.github.io/cat-analytics-brasil/`.

Se a pasta `.github` não subir pelo navegador (o macOS esconde pastas com ponto), crie o arquivo manualmente em **Add file → Create new file**, com o nome `.github/workflows/atualizar-e-publicar.yml`, e cole o conteúdo.

## Atualização automática

Todo dia 12 o GitHub roda o pipeline (SUSEP muda todo mês; Atlas, clima e macro quando houver dado novo), grava os CSVs novos no repositório e republica o site. Se alguma fonte estiver fora do ar, a publicação segue com os últimos dados bons e o erro aparece na aba **Actions**. Para atualizar na hora: **Actions → Run workflow**.

Leva de 20 a 60 minutos (o arquivo da SUSEP tem ~600 MB). O plano gratuito do GitHub cobre com folga.

**Atlas Digital de Desastres**: o endereço do arquivo tem a data da edição (`URL_ATLAS` em `pipeline/scripts/config.py`). Quando sair edição nova, troque o endereço ali.

## Alternativa sem GitHub (só publicar, sem atualização automática)

Em app.netlify.com/drop, arraste a pasta `site`. O Netlify dá um endereço na hora. Para atualizar, rode o pipeline no seu computador e arraste a pasta de novo.

## Rodar no computador

```bash
pip install -r pipeline/requirements.txt
npm install -g mapshaper
bash pipeline/run_pipeline.sh          # baixa as fontes, gera os CSVs e copia para site/data
cd site && python3 -m http.server 8000 # abra http://localhost:8000
```

## Detalhes

- **Links com filtros**: os filtros ficam no endereço (ex.: `?uf=RS&seg=S2`); é só copiar e mandar.
- **Celular**: no Chrome (Android) ou Safari (iPhone), "Adicionar à tela inicial" instala como app. Depois da primeira visita, abre mesmo sem internet, com os dados da última visita.
- **Tema escuro**: segue a configuração do aparelho.
- **Tamanho**: ~13 MB de dados, baixados sob demanda por aba (o servidor envia comprimido).
- `site/js/runtime.js` carrega os CSVs, guarda os filtros e redesenha as abas; os demais arquivos em `site/js/` são os gráficos e tabelas de cada aba.

Estimativas indicativas, feitas só com dados públicos: não substituem modelo cat nem dados da cedente. Método completo na aba "Método e fontes".
