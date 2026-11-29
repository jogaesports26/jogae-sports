# 6. Operação de clientes

Vale depois da publicação da etapa B em diante. Não há tela nem rota para isto: é feito no servidor.

## Comandos

```bash
docker exec jogae-api node dist/cli/organization.js list
docker exec jogae-api node dist/cli/organization.js suspend <link> "motivo"
docker exec jogae-api node dist/cli/organization.js activate <link> "motivo"
docker exec jogae-api node dist/cli/organization.js history <link>
docker exec jogae-api node dist/cli/organization.js demo <link> on|off
```

`<link>` é o endereço da lojinha (por exemplo `arena-green`). O motivo é obrigatório e fica no registro.

`demo on` marca uma conta de demonstração, que deixa de entrar nos números do [Painel do Dono](09-painel-do-dono.md). O seed já cria as contas dele marcadas.

Depois da publicação do [Painel do Dono](09-painel-do-dono.md), suspender e reativar também poderão ser feitos por ele, com o mesmo efeito.

## Efeito da suspensão

| Quem | Continua | Fica bloqueado |
|---|---|---|
| Proprietário e equipe | entrar e consultar o painel | criar, alterar e apagar qualquer coisa |
| Jogador | ver a lojinha e a agenda, cancelar a própria reserva | reservar, remarcar, entrar na fila |

Nada é apagado. Vale na hora, mesmo para quem já está com o login aberto. A lojinha não mostra aviso antes: o jogador vê a mensagem ao tentar reservar.

Cadastros novos nascem ativos: a ativação antes do primeiro acesso (decisão D4) ainda não foi feita.

## Registro de ações

Tabela `AuditLog`, somente inserção (o banco recusa alterar ou apagar).

| Registrado | O que fica guardado |
|---|---|
| equipe: criar, trocar papel, desativar | papel e situação |
| perfil da arena e tema | nomes dos campos alterados |
| quadras, preços e bloqueios semanais | valores enviados |
| cupons | código, desconto, limite e validade |
| reservas: status, remarcar, cancelar (arena e jogador) | novos horários ou status |
| clientes: editar ficha e exportar | nomes dos campos (nunca o conteúdo) |
| suspender e reativar | motivo |

Senhas, anotações, telefones e fotos não são gravados.

**Limites:** guarda o que foi pedido, não o valor anterior; é gravado logo depois da ação, não na mesma transação (se a gravação falhar, a ação vale e o erro vai para o log da API); login e tentativas de login não são registrados; não há limpeza automática dos registros antigos.
