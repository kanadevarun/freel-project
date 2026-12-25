-- +migrate Up
-- Airlines, keyed by their 2-letter IATA airline code, so air bookings and
-- shipments can point at a real carrier row (shipments.carrier_scac has a
-- foreign key to carriers). supported_modes marks them as air carriers.
INSERT INTO carriers (scac, name, supported_modes, is_active) VALUES
  ('QR', 'Qatar Airways Cargo', '["AIR"]', 1),
  ('EK', 'Emirates SkyCargo', '["AIR"]', 1),
  ('CX', 'Cathay Cargo', '["AIR"]', 1),
  ('LH', 'Lufthansa Cargo', '["AIR"]', 1),
  ('AF', 'Air France Cargo', '["AIR"]', 1),
  ('KL', 'KLM Cargo', '["AIR"]', 1),
  ('AI', 'Air India Cargo', '["AIR"]', 1),
  ('6E', 'IndiGo CarGo', '["AIR"]', 1),
  ('SQ', 'Singapore Airlines Cargo', '["AIR"]', 1),
  ('TK', 'Turkish Cargo', '["AIR"]', 1),
  ('EY', 'Etihad Cargo', '["AIR"]', 1)
ON DUPLICATE KEY UPDATE name = VALUES(name), supported_modes = VALUES(supported_modes);

-- +migrate Down
DELETE FROM carriers WHERE scac IN ('QR','EK','CX','LH','AF','KL','AI','6E','SQ','TK','EY');
