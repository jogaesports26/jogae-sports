# 7. Ambiente de teste

Cópia do sistema com o código da pasta atual e dados de demonstração, para usar no navegador sem tocar em produção. Projeto Compose `jogae-ensaio`, só em `127.0.0.1:8120`.

## Usar

No servidor, na pasta do repositório:

```bash
ambiente-teste/ambiente.sh subir
```

Constrói as imagens do código atual, sobe banco, API, site e proxy, e carrega os dados na primeira vez. Rodar de novo atualiza com o código mais recente.

Do seu computador, abra o túnel e acesse `http://localhost:8120`:

```bash
ssh -L 8120:127.0.0.1:8120 usuario@endereco-do-servidor
```

## Contas

| Quem | E-mail | Senha (em `ambiente-teste/.env`) |
|---|---|---|
| Dono | `contato@arenavitoria.test` | `ENSAIO_SENHA_DONO` |
| Atendente | `renata.arenavitoria@jogaeseed.test` ("Sou funcionário") | `ENSAIO_SENHA_EQUIPE` |
| Somente visualiza | `paulo.arenavitoria@jogaeseed.test` ("Sou funcionário") | `ENSAIO_SENHA_EQUIPE` |
| Jogador | telefone `11988887001` | o código aparece na tela |

Outras arenas: `/ace-tenis`, `/praiana-volei`, `/move-mais`. Administrador: crie um pela tela Equipe.

## Painel do Dono

Em `http://localhost:8120/plataforma`. Crie o seu acesso de teste (ou troque `create` por `reset`, com o mesmo e-mail e sem o nome, se ele já existir):

```bash
docker exec jogae-ensaio-api node dist/cli/platform-admin.js create voce@jogae.test "Seu nome"
```

A senha provisória e a chave do autenticador aparecem uma vez. No aplicativo autenticador do celular, adicione uma conta digitando a chave. As arenas de teste são de demonstração: marque **Incluir contas de demonstração** para vê-las.

## Outros comandos

| Comando | Efeito |
|---|---|
| `ambiente-teste/ambiente.sh dados` | volta as contas de demonstração ao estado inicial |
| `ambiente-teste/ambiente.sh situacao` | mostra os contêineres |
| `ambiente-teste/ambiente.sh parar` | desliga e descarta os dados |

Suspender uma arena no teste: `docker exec jogae-ensaio-api node dist/cli/organization.js suspend arena-vitoria "teste"`.

Como a API vai funcionar depois do [isolamento no banco](08-isolamento-no-banco.md), aqui ela já conecta com o usuário restrito `jogae_app`.

## O que é diferente de produção

- Banco em memória: some ao parar o ambiente ou reiniciar o servidor, que não o religa sozinho.
- Sem chave de IA (o chat responde que não está configurado), sem previsão do tempo e sem envio de mensagens.
- Sem HTTPS (acesso só pelo túnel).
- Não usar dados reais.
