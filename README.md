# Controladoria Rural

Contas a pagar e a receber da fazenda, resultado por safra e por centro de custo, e a projeção do caixa dos próximos 90 dias. Funciona sem internet e sincroniza entre aparelhos.

![Contas](prints/1-contas.jpg)

## O que faz
- **Contas a pagar e a receber** com vencimento, fornecedor ou cliente, categoria e **centro de custo** (Lavoura, Pecuária, Leite, Máquinas, Administrativo, Geral).
- **Tela Contas:** o que está atrasado, vence em 7 dias, em 30 dias e depois. Cada linha tem o botão **Pagar** ou **Receber**.
- **Baixa** com data e forma de pagamento (Pix, boleto, transferência, dinheiro...). Dá para **desfazer**.
- **Parcelamento** de 2 a 60 parcelas mensais (financiamento de trator, por exemplo). A última parcela absorve os centavos: R$ 100 em 3 vezes vira 33,33 + 33,33 + 33,34.
- **Resultado por safra** (julho a junho) ou por mês: receitas, despesas, resultado e margem, por centro de custo e por categoria.
- **Previsto e realizado:** o previsto vem do vencimento; o realizado, da data em que foi pago ou recebido.
- **Caixa dos próximos 90 dias:** a partir do saldo que você informar, mostra quanto entra e sai em cada faixa e **avisa quando o caixa fica negativo**.
- **Perfis:** `dono` e `gerente` fazem tudo. `campo` só lança **despesa** (ainda sem pagamento) e vê **apenas o que ele mesmo lançou**. Não vê Contas nem Resultado.
- **Planilha CSV** de todos os lançamentos, cópia de segurança e impressão do resultado.
- **Offline primeiro**, com sincronização por Supabase (opcional).

## Usar só neste aparelho
Abra `index.html` por um servidor estático (por exemplo `python3 -m http.server`) ou publique no GitHub Pages. Sem configurar a nuvem, o app roda no modo local e guarda os dados no navegador. Em **Ajustes > Carregar exemplos** você vê o app preenchido.

## Ligar a nuvem (Supabase)
1. Crie um projeto gratuito em supabase.com.
2. Em **SQL Editor**, cole `supabase/schema.sql` e execute.
3. Em **Authentication > Providers > Email**, desligue o cadastro aberto se quiser que só o dono convide pessoas.
4. Em **Project Settings > API**, copie a *Project URL* e a chave *anon* para `js/config.js`:
   ```js
   window.AGRO_CONFIG = { url: "https://SEU-PROJETO.supabase.co", anon: "SUA_CHAVE_ANON" };
   ```
5. No app, **Primeira vez? Criar conta**. A primeira conta vira **dono**.
6. Para convidar um funcionário, crie o usuário em **Authentication > Users** com este *user metadata*:
   ```json
   { "propriedade_id": "ID-DA-PROPRIEDADE", "role": "campo", "nome": "Marcos" }
   ```
   O convidado nunca vira dono. O ID da propriedade está na tabela `propriedades`.

A chave `anon` pode ficar no código. A proteção está nas regras de linha (RLS) do `schema.sql`. Neste app elas valem de verdade para o perfil campo: o servidor só entrega a ele os lançamentos que ele criou, só aceita despesa nova ainda não paga, não deixa assinar em nome de outra pessoa e não deixa alterar o saldo.

## Como o caixa é estimado
`caixa estimado = saldo informado + recebimentos − pagamentos` feitos **depois da data do saldo**, mais o que está previsto nas faixas seguintes. Se um pagamento ou recebimento não for lançado, o caixa estimado fica diferente do real. Atualize o saldo de vez em quando com o valor do banco.

## Sincronização
Cada lançamento tem um `id` único. Alterações vão para uma fila e são enviadas em lotes, depois o app baixa o que mudou. Se duas pessoas editarem o mesmo lançamento, vale a última edição que chegar ao servidor. Exclusões são lógicas (`deleted = true`). O saldo em caixa é gravado na propriedade e só o dono ou gerente o altera.

## Testes
`tests/test_controladoria.py` roda 42 verificações no Chromium (Playwright): validações, valor em formato brasileiro, parcelamento com centavos, baixa e desfazer, filtros, XSS, resultado da safra, aviso de caixa negativo, CSV, persistência, login, perfis, offline, sessão expirada, saldo gravado pelo dono e bloqueio de receita do perfil campo no servidor. A parte de nuvem usa `tests/mock_supabase.py`, que imita o Supabase com as mesmas regras.

```
pip install playwright && playwright install chromium
python3 tests/test_controladoria.py
```

O `schema.sql` e as regras por perfil também foram testados em um Postgres 16 local.

## Limites (leia antes de usar)
- **Não foi testado em um Supabase de verdade.** Os testes usaram servidor simulado e Postgres local. Na primeira configuração, confira login, um lançamento, uma baixa e a sincronização com dois aparelhos.
- **Não é contabilidade.** O app organiza o que a pessoa lança. Não emite nota, não calcula imposto nem depreciação, não faz o Livro Caixa do produtor rural nem substitui o contador ou a declaração de imposto.
- **Sem integração com banco.** Não importa extrato (OFX) nem concilia: pagamentos e recebimentos entram à mão.
- O resultado é por **vencimento** (previsto). O que já foi pago ou recebido aparece à parte, como realizado. Não é regime de competência no sentido contábil.
- Última edição vence em conflito de edição; não há fusão campo a campo.
- Um único saldo inicial para a propriedade toda: não há várias contas bancárias.

## Estrutura
```
index.html  css/  js/ (config.js, data.js, app.js)  sw.js  manifest.webmanifest  icons/
supabase/schema.sql   tests/   prints/
```
