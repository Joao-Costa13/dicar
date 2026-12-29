-- Migration 002: códigos de verificação com hash e tentativas + tabela de rate limit (item S5)
--
-- Precisa rodar ANTES do deploy da versão que inclui o S5: o código novo usa estas colunas
-- e a tabela rate_limits. A versão atual em produção continua funcionando depois dela
-- (só usa codigo_verificacao, que fica maior, e ignora as colunas novas).
--
-- Escrita para TiDB (usa ADD COLUMN IF NOT EXISTS, extensão do TiDB) e idempotente:
-- rodar de novo não muda nada.

-- 1) codigo_verificacao passa a guardar o SHA-256 do código (64 caracteres hex) em vez do código em claro.
--    Aumentar o tamanho de um VARCHAR não reescreve dados.
ALTER TABLE usuarios MODIFY COLUMN codigo_verificacao varchar(64) DEFAULT NULL;

-- 2) Para que serve o código pendente: um código de cadastro não pode redefinir senha e vice-versa.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS codigo_tipo enum('CADASTRO','RESET') DEFAULT NULL AFTER codigo_verificacao;

-- 3) Tentativas erradas no código atual; depois de 5 o código deixa de valer.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS codigo_tentativas int NOT NULL DEFAULT 0 AFTER codigo_tipo;

-- 4) Contadores do rate limit, compartilhados entre as instâncias serverless da Vercel.
--    chave = 'ip:<ip>' ou 'email:<email>'. Linhas vencidas são apagadas aos poucos pela própria API.
CREATE TABLE IF NOT EXISTS `rate_limits` (
  `chave` varchar(191) NOT NULL,
  `total` int NOT NULL,
  `expira_em` datetime NOT NULL,
  PRIMARY KEY (`chave`),
  KEY `idx_rate_limits_expira` (`expira_em`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

-- 5) Verificação (só leitura): as três colunas devem aparecer com os tipos acima e a tabela deve existir.
SHOW COLUMNS FROM usuarios WHERE Field IN ('codigo_verificacao', 'codigo_tipo', 'codigo_tentativas');
SHOW CREATE TABLE rate_limits;

-- Observação: códigos pendentes gerados pela versão antiga (em texto puro e sem codigo_tipo)
-- deixam de ser aceitos quando o deploy novo entrar. Eles valem só 15 minutos; quem estiver
-- no meio de um cadastro nesse momento precisa pedir um novo código.
