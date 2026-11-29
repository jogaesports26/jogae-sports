-- Separado da migração seguinte: o PostgreSQL não deixa usar um valor de enum na transação que o cria.
ALTER TYPE "Role" ADD VALUE 'STAFF';
