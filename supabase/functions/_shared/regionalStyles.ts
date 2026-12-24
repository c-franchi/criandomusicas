// Shared stable style IDs: labels follow the UI language; technical descriptions never set vocal language.
export const regionalStyles = {
  it: [
    { id: 'ballata_italiana', label: 'Ballata italiana', image: 'pop', prompt: 'Italian melodic ballad, expressive vocals, piano and strings, soaring melodic chorus' },
    { id: 'pop_italiano', label: 'Pop italiano', image: 'pop', prompt: 'Contemporary Italian pop, melodic hooks, polished drums and warm keyboards' },
    { id: 'classici_italiani', label: 'Classici italiani', image: 'classico', prompt: 'Classic Italian singer-songwriter chanson, 1960s and 1970s orchestral pop, acoustic guitar and lyrical melodies' },
    { id: 'pop_italiano_90', label: "Pop anni '90", image: 'pop', prompt: '1990s Italian pop, warm synthesizers, melodic electric guitar and anthemic chorus' },
    { id: 'rap_italiano', label: 'Rap italiano', image: 'rap', prompt: 'Italian contemporary rap, rhythmic vocal flow, modern hip-hop drums and deep bass' },
    { id: 'pop_napoletano', label: 'Pop napoletano', image: 'mpb', prompt: 'Neapolitan melodic pop, mandolin, acoustic guitar, passionate vocal phrasing and Mediterranean harmonies; retain the requested vocal language' },
    { id: 'acustica', label: 'Acustica', image: 'mpb', prompt: 'Intimate acoustic song, fingerpicked acoustic guitar, gentle piano, natural close vocals' },
    { id: 'italo_dance', label: 'Dance / elettronica', image: 'eletronico', prompt: 'Italo dance, four-on-the-floor electronic drums, bright synthesizers and melodic dance hooks' },
    { id: 'rock_italiano', label: 'Rock italiano', image: 'rock', prompt: 'Italian melodic rock, electric guitars, live drums and expressive melodic vocals' },
    { id: 'pop_internazionale', label: 'Pop internazionale', image: 'pop', prompt: 'International contemporary pop, catchy hooks and polished production; retain the requested vocal language' },
  ],
  es: [
    { id: 'balada_latina', label: 'Balada romántica', image: 'pop', prompt: 'Latin romantic ballad, expressive melodic vocals, piano, strings and warm acoustic guitar' },
    { id: 'pop_latino', label: 'Pop latino', image: 'pop', prompt: 'Contemporary Latin pop, melodic hooks, warm guitars and syncopated percussion' },
    { id: 'rock_espanol', label: 'Rock en español', image: 'rock', prompt: 'Spanish-language melodic rock, electric guitars, live drums and anthemic vocals' },
    { id: 'reggaeton', label: 'Reggaetón / Urbano', image: 'rap', prompt: 'Latin urban reggaeton, dembow rhythm, deep bass and catchy rhythmic vocal hooks' },
    { id: 'salsa', label: 'Salsa', image: 'pagode', prompt: 'Salsa, clave rhythm, congas, timbales, brass and syncopated piano montuno' },
    { id: 'cumbia', label: 'Cumbia', image: 'forro', prompt: 'Cumbia, swaying dance rhythm, hand percussion, accordion and melodic bass' },
    { id: 'bachata', label: 'Bachata', image: 'bossa', prompt: 'Romantic bachata, syncopated nylon-string guitar, bongos and guira' },
    { id: 'acustico_latino', label: 'Acústico', image: 'mpb', prompt: 'Intimate Latin acoustic song, nylon-string guitar, gentle piano and natural vocals' },
    { id: 'flamenco_pop', label: 'Flamenco pop / Rumba', image: 'mpb', prompt: 'Flamenco pop rumba, Spanish nylon-string guitar, palmas handclaps and expressive vocal ornamentation' },
    { id: 'bolero', label: 'Bolero', image: 'bossa', prompt: 'Traditional romantic Latin bolero, slow elegant rhythm, nylon-string guitar and warm strings' },
  ],
} as const;

export function regionalStyleOptions(language: string) {
  const locale = language.toLowerCase().split('-')[0];
  return locale === 'it' ? regionalStyles.it : locale === 'es' ? regionalStyles.es : null;
}

export function regionalStyleInstruction(id: string): string {
  return [...regionalStyles.it, ...regionalStyles.es].find(style => style.id === id)?.prompt ?? id;
}

export function regionalStyleImage(id: string): string {
  return [...regionalStyles.it, ...regionalStyles.es].find(style => style.id === id)?.image ?? id;
}