-- Forward-only hardening: preserve checksums of migration 002 already applied.
-- Published member codes remain stable; future database-generated codes use a CSPRNG.
CREATE OR REPLACE FUNCTION br.gen_member_code() RETURNS text AS $$
DECLARE
  alphabet CONSTANT text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  hexdigest CONSTANT text := replace(gen_random_uuid()::text, '-', '');
  code text := '';
  i int;
  byte int;
BEGIN
  FOR i IN 1..8 LOOP
    byte := ('x' || substr(hexdigest, (i-1)*2+1, 2))::bit(8)::int;
    code := code || substr(alphabet, (byte % 32) + 1, 1);
  END LOOP;
  RETURN code;
END;
$$ LANGUAGE plpgsql;
