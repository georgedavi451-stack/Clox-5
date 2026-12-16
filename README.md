# CLOX Core 0.1 + CLOX Studio 1.0

Este pacote preserva as rotas e o protocolo WebSocket do CLOX Core 0.1 e adiciona o editor no caminho `/studio`.

## O que o Studio 1.0 faz

- Cria cena 3D com Three.js (via CDN).
- Adiciona cubo, esfera, cilindro e plano.
- Seleciona objetos clicando na cena e pela lista de hierarquia.
- Move, gira e escala o objeto selecionado usando controles numéricos.
- Altera nome e cor dos objetos.
- Importa modelos `.glb` e `.gltf` (GLB recomendado para arquivo único).
- Salva projetos no armazenamento local do navegador.
- Exporta e importa o projeto em JSON.
- Exporta a cena como `.glb`.
- Consulta o estado do CLOX Core e cria/lista salas usando a API existente.

## Instalação no Render/GitHub

1. Faça backup do repositório atual.
2. Substitua `package.json`, `server.js` e `README.md` pelos arquivos deste pacote.
3. Envie também a pasta `public/studio/` inteira.
4. Faça commit/push no GitHub. O Render deve iniciar um novo deploy automaticamente.
5. Abra `https://SEU-SERVICO.onrender.com/studio`.

Não apague as variáveis de ambiente atuais do Render. O servidor continua usando `PORT`, `HOST`, `MAX_ROOMS`, `MAX_PLAYERS_PER_ROOM` e `CORS_ORIGIN`.

## Testes locais

- Node.js 18 ou superior.
- `npm install`
- `npm start`
- Abra `http://localhost:3000/health` e `http://localhost:3000/studio`.

## Importante sobre a integração

O editor consulta `/health`, `/api/rooms` e usa `POST /api/rooms`, que já existem no Core. O Core 0.1 não tem API de contas, banco de dados ou armazenamento de projetos. Por isso, salvar projeto nesta versão usa `localStorage` do navegador; exportar JSON/GLB cria arquivos no dispositivo. Os projetos ainda não ficam sincronizados entre aparelhos nem armazenados no servidor.

O Studio carrega Three.js e loaders do jsDelivr por CDN; é necessária conexão com a internet para abrir o editor 3D. O servidor continua podendo iniciar sem carregar a página do Studio.

## Limitações de segurança

Esta é uma versão inicial de editor. Não execute scripts arbitrários importados de projetos. O servidor não executa código dos jogos. Antes de abrir publicação pública, adicione autenticação, autorização, limites de uso, validação de arquivos e armazenamento persistente.
