// @ts-nocheck -- Bun test types are outside the frontend configuration.
import { test, expect } from 'bun:test';
import { regionalStyleOptions, regionalStyleInstruction } from '../../supabase/functions/_shared/regionalStyles';

test('Italian offers include the requested local genres', () => {
  const ids = regionalStyleOptions('it-IT')?.map(s => s.id);
  for (const id of ['ballata_italiana', 'pop_italiano', 'classici_italiani', 'pop_italiano_90', 'rap_italiano', 'pop_napoletano', 'acustica', 'italo_dance', 'rock_italiano']) expect(ids).toContain(id);
});
test('Spanish offers include separate Latin dance genres and flamenco', () => {
  const ids = regionalStyleOptions('es')?.map(s => s.id);
  for (const id of ['balada_latina', 'pop_latino', 'rock_espanol', 'reggaeton', 'salsa', 'cumbia', 'bachata', 'flamenco_pop', 'bolero']) expect(ids).toContain(id);
});
test('Portuguese and English retain their current genre lists', () => {
  expect(regionalStyleOptions('pt-BR')).toBeNull();
  expect(regionalStyleOptions('en')).toBeNull();
  expect(regionalStyleInstruction('sertanejo_raiz')).toBe('sertanejo_raiz');
});
test('regional IDs resolve to concrete instrument and rhythm instructions', () => {
  expect(regionalStyleInstruction('pop_napoletano')).toContain('mandolin');
  expect(regionalStyleInstruction('salsa')).toContain('clave rhythm');
  expect(regionalStyleInstruction('bachata')).toContain('bongos');
  expect(regionalStyleInstruction('ballata_italiana')).toContain('piano and strings');
  expect(regionalStyleInstruction('CUSTOM STYLE')).toBe('CUSTOM STYLE');
});