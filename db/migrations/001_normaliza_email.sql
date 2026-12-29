-- Migration 001: normaliza os e-mails para minúsculas e sem espaços (item A7)
--
-- Contexto: usuarios.email usa collation utf8mb4_bin, então 'Joao@x.com' e 'joao@x.com'
-- eram contas diferentes. A partir desta versão a API grava e busca sempre em minúsculas.
--
-- Pode rodar ANTES do deploy: a versão atual em produção continua funcionando.
-- É idempotente: rodar de novo não muda nada.

-- 1) Conferência (só leitura). Precisa voltar VAZIO. Se voltar alguma linha,
--    PARE e não rode o UPDATE: há contas que viram duplicadas após a normalização.
SELECT LOWER(TRIM(email)) AS email_normalizado, COUNT(*) AS contas, GROUP_CONCAT(id) AS ids
FROM usuarios
GROUP BY LOWER(TRIM(email))
HAVING COUNT(*) > 1;

-- 2) Quantas linhas serão alteradas (só leitura, para conferir o resultado do UPDATE)
SELECT COUNT(*) AS a_normalizar FROM usuarios WHERE email <> LOWER(TRIM(email));

-- 3) Normalização
UPDATE usuarios SET email = LOWER(TRIM(email)) WHERE email <> LOWER(TRIM(email));

-- 4) Verificação (só leitura). Precisa voltar 0.
SELECT COUNT(*) AS restantes FROM usuarios WHERE email <> LOWER(TRIM(email));
