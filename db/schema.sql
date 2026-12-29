-- Schema do DiCar
-- Gerado a partir do dump de produção (TiDB Serverless 7.5.6, compatível com MySQL 8) em 28/12/2026.
-- Reflete o banco depois de aplicar as migrations em db/migrations/ (001 a 003).
-- Mudanças futuras entram como novas migrations numeradas, e este arquivo é atualizado junto.
--
-- Diferenças em relação ao dump original:
--   * sem DROP TABLE (rodar este arquivo nunca apaga dados);
--   * CREATE TABLE IF NOT EXISTS, em ordem de dependência;
--   * sem AUTO_INCREMENT inicial e sem comentários específicos do TiDB (/*T![clustered_index]*/);
--   * constraints renomeadas (no TiDB todas se chamavam `fk_1`; no MySQL o nome precisa ser único por banco).
--
-- Colunas que existem no banco mas ainda não são usadas pela aplicação:
--   manutencoes.categoria, manutencoes.local_servico,
--   pendencias.categoria, pendencias.custo_estimado
--
-- Atenção: a collation é utf8mb4_bin (binária), então comparações de texto diferenciam
-- maiúsculas de minúsculas. Por isso a API normaliza os e-mails para minúsculas.

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `usuarios` (
  `id` int NOT NULL AUTO_INCREMENT,
  `nome` varchar(100) NOT NULL,
  `email` varchar(120) NOT NULL, -- sempre em minúsculas (migration 001)
  `senha_hash` varchar(255) DEFAULT NULL,
  `google_id` varchar(100) DEFAULT NULL,
  `verificado` tinyint(1) DEFAULT '0',
  `codigo_verificacao` varchar(64) DEFAULT NULL, -- SHA-256 do código (migration 002)
  `codigo_tipo` enum('CADASTRO','RESET') DEFAULT NULL,
  `codigo_tentativas` int NOT NULL DEFAULT 0,
  `codigo_expira_em` datetime DEFAULT NULL,
  `criado_em` timestamp DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`),
  UNIQUE KEY `google_id` (`google_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `veiculos` (
  `id` int NOT NULL AUTO_INCREMENT,
  `usuario_id` int NOT NULL,
  `modelo` varchar(100) NOT NULL,
  `ano` int NOT NULL,
  `km_atual` int DEFAULT NULL, -- hodômetro (migration 003)
  `financiado` tinyint(1) DEFAULT '0',
  `valor_total_financiado` decimal(10,2) DEFAULT '0.00',
  `valor_parcela_base` decimal(10,2) DEFAULT '0.00',
  `parcelas_totais` int DEFAULT '0',
  `criado_em` timestamp DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `fk_veiculos_usuario` (`usuario_id`),
  CONSTRAINT `fk_veiculos_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `parcelas_pagas` (
  `id` int NOT NULL AUTO_INCREMENT,
  `veiculo_id` int NOT NULL,
  `numero_parcela` int NOT NULL,
  `valor_pago` decimal(10,2) NOT NULL,
  `data_pagamento` date NOT NULL,
  `observacao` varchar(150) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_parcela_veiculo` (`veiculo_id`,`numero_parcela`),
  CONSTRAINT `fk_parcelas_veiculo` FOREIGN KEY (`veiculo_id`) REFERENCES `veiculos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `pendencias` (
  `id` int NOT NULL AUTO_INCREMENT,
  `veiculo_id` int NOT NULL,
  `titulo` varchar(120) NOT NULL,
  `categoria` varchar(50) DEFAULT 'Geral',
  `prioridade` enum('ALTA','MEDIA','BAIXA') NOT NULL DEFAULT 'MEDIA',
  `custo_estimado` decimal(10,2) DEFAULT '0.00',
  `criado_em` timestamp DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `fk_pendencias_veiculo` (`veiculo_id`),
  CONSTRAINT `fk_pendencias_veiculo` FOREIGN KEY (`veiculo_id`) REFERENCES `veiculos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `manutencoes` (
  `id` int NOT NULL AUTO_INCREMENT,
  `veiculo_id` int NOT NULL,
  `titulo` varchar(120) NOT NULL,
  `categoria` varchar(50) DEFAULT 'Geral',
  `data_servico` date NOT NULL,
  `km_servico` int DEFAULT NULL,
  `km_proxima` int DEFAULT NULL,
  `data_proxima` varchar(7) DEFAULT NULL, -- formato 'YYYY-MM' (vem de <input type="month">)
  `valor` decimal(10,2) NOT NULL DEFAULT '0.00',
  `valor_mao_obra` decimal(10,2) DEFAULT '0.00',
  `local_servico` varchar(100) DEFAULT NULL,
  `link_comprovante` varchar(500) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `fk_manutencoes_veiculo` (`veiculo_id`),
  CONSTRAINT `fk_manutencoes_veiculo` FOREIGN KEY (`veiculo_id`) REFERENCES `veiculos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `despesas_fixas` (
  `id` int NOT NULL AUTO_INCREMENT,
  `veiculo_id` int NOT NULL,
  `titulo` varchar(100) NOT NULL,
  `valor_padrao` decimal(10,2) NOT NULL,
  `dia_vencimento` int NOT NULL,
  `link_pasta_drive` varchar(500) DEFAULT NULL,
  `ativo` tinyint(1) DEFAULT '1',
  PRIMARY KEY (`id`),
  KEY `fk_despesas_fixas_veiculo` (`veiculo_id`),
  CONSTRAINT `fk_despesas_fixas_veiculo` FOREIGN KEY (`veiculo_id`) REFERENCES `veiculos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `pagamentos_fixos` (
  `id` int NOT NULL AUTO_INCREMENT,
  `despesa_fixa_id` int NOT NULL,
  `mes_ano` varchar(7) NOT NULL, -- formato 'YYYY-MM'
  `valor_pago` decimal(10,2) NOT NULL,
  `data_pagamento` date NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_pagamento_mes` (`despesa_fixa_id`,`mes_ano`),
  CONSTRAINT `fk_pagamentos_despesa_fixa` FOREIGN KEY (`despesa_fixa_id`) REFERENCES `despesas_fixas` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `abastecimentos` (
  `id` int NOT NULL AUTO_INCREMENT,
  `veiculo_id` int NOT NULL,
  `data_abastecimento` date NOT NULL,
  `valor` decimal(10,2) NOT NULL,
  `km` int DEFAULT NULL, -- km no painel (migration 003)
  `litros` decimal(6,2) DEFAULT NULL,
  `tanque_cheio` tinyint(1) NOT NULL DEFAULT 0, -- migration 003
  PRIMARY KEY (`id`),
  KEY `fk_abastecimentos_veiculo` (`veiculo_id`),
  CONSTRAINT `fk_abastecimentos_veiculo` FOREIGN KEY (`veiculo_id`) REFERENCES `veiculos` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;

CREATE TABLE IF NOT EXISTS `rate_limits` (
  `chave` varchar(191) NOT NULL, -- 'ip:<ip>' ou 'email:<email>'
  `total` int NOT NULL,
  `expira_em` datetime NOT NULL,
  PRIMARY KEY (`chave`),
  KEY `idx_rate_limits_expira` (`expira_em`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
