# Avaliação de Ementas

Sistema para avaliar ementas geradas a partir de um inteiro teor. O avaliador lê o texto
completo do processo e responde a um questionário sobre cada ementa.

## O que dá para fazer

**Avaliador**

- Entrar e avaliar sem criar conta.
- Ler o inteiro teor e avaliar cada ementa do processo.
- Parar e continuar depois de onde parou, inclusive em outro aparelho.

**Administrador**

- Cadastrar inteiros teores e suas ementas.
- Criar e editar as perguntas do questionário.
- Convidar e gerenciar avaliadores.
- Ver os resultados por ementa e exportar as respostas em planilha.

## Como rodar

Requisitos: Node.js 22.18 ou mais recente e um banco PostgreSQL.

1. Instale as dependências:

   ```bash
   npm install
   ```

2. Crie o arquivo de configuração e preencha-o seguindo os comentários:

   ```bash
   cp .env.example .env
   ```

3. Se for usar o banco local via Docker, suba o banco:

   ```bash
   npm run db:up
   ```

4. Inicie a aplicação:

   ```bash
   npm run dev
   ```

5. Abra no navegador:

   - Avaliador: http://localhost:5173/
   - Admin: http://localhost:5173/admin

### Produção

```bash
npm run build
npm start
```
