-- Migration 003: hodômetro do veículo e dados de consumo nos abastecimentos (Fase 4)
--
-- Precisa rodar ANTES do deploy da Fase 4. Só adiciona colunas que aceitam vazio,
-- então a versão atual em produção continua funcionando depois dela.
-- Escrita para TiDB (ADD COLUMN IF NOT EXISTS) e idempotente: rodar de novo não muda nada.

-- 1) Quilometragem atual do carro. Sobe sozinha quando um abastecimento ou uma
--    manutenção é registrado com km maior; o usuário também pode corrigir à mão.
ALTER TABLE veiculos ADD COLUMN IF NOT EXISTS km_atual int DEFAULT NULL AFTER ano;

-- 2) KM no painel na hora do abastecimento (opcional). Sem ele não dá para calcular km/l.
ALTER TABLE abastecimentos ADD COLUMN IF NOT EXISTS km int DEFAULT NULL AFTER valor;

-- 3) Se encheu o tanque. O consumo é calculado de tanque cheio a tanque cheio.
--    (A coluna `litros` já existe desde o schema inicial.)
ALTER TABLE abastecimentos ADD COLUMN IF NOT EXISTS tanque_cheio tinyint(1) NOT NULL DEFAULT 0 AFTER litros;

-- 4) Verificação (só leitura)
SHOW COLUMNS FROM veiculos WHERE Field = 'km_atual';
SHOW COLUMNS FROM abastecimentos WHERE Field IN ('km', 'litros', 'tanque_cheio');
