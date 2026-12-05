# Extensão Chrome — Pega-Oferta Painel Lateral Pro (v2.0)

Painel lateral completo (Manifest V3) com todas as funcionalidades do fluxo de ofertas:
- **Captura automática** na Amazon, Mercado Livre, Shopee, AliExpress, Shein e Magazine Luiza (com opção de auto-atualização ao trocar de aba).
- **Valor com cupom automático**: detecta cupons na página (percentual, valor fixo em R$ ou "R$ X com Cupom" no Mercado Livre/Amazon/Shopee/etc.) e aplica automaticamente o preço final, com botão rápido para alternar entre preço com e sem cupom.
- **Múltiplos Perfis de Negócio**: gerencie servidores, marcas, tags/APIs de afiliado, templates e temas de banner isoladamente.
- **Modo Servidor Centralizado (Pega-Oferta)** + **Modo Local**: converte links pelo painel (`/api/v1/extensao/converter`) ou localmente, sincroniza cookies e CSRF da Amazon e Mercado Livre (manual e automático a cada 15 min), e importa canais do painel.
- **Banner 1080×1080**: renderizado direto no navegador com 4 temas, logotipo sincronizado do painel ou selo da loja parceira, download JPG e cópia PNG.
- **Copy com IA (Google Gemini)**: gera descrições persuasivas com 1 clique.
- **Disparo Completo**: copie o texto, poste com banner no **Telegram** e **WhatsApp**, ou clique em **Salvar no Catálogo** / **Salvar e Disparar** direto no Pega-Oferta.
- **Histórico & Categorias**: restaure ofertas anteriores no editor e exporte o histórico em JSON ou CSV.

## Como instalar
1. Abra `chrome://extensions` (ou `edge://extensions` / `brave://extensions`).
2. Ligue o **Modo do desenvolvedor** no canto superior direito.
3. Clique em **Carregar sem compactação** e selecione a pasta `extensao-chrome`.
4. Clique no ícone da extensão para abrir o **Painel Lateral**, acesse **Configurações (⚙️) → Perfis de Negócio**, informe a URL do servidor (`http://localhost:3000` ou sua VPS) e o **Token de API** (`po_live_...`) gerado em **Conexões → Gerar token**, depois clique em **Importar do Painel** e **Salvar Perfil**.
