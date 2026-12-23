// Einstellungen der App. Hier steht nichts Geheimes:
// Die Supabase-Adresse und der öffentliche Schlüssel (anon / publishable key)
// sind dafür gedacht, im Browser zu stehen. Geschützt werden die Daten
// durch die Zugriffsregeln in supabase/schema.sql.
window.APP_CONFIG = {
  supabaseUrl: 'https://ptpernexggcsdsnlglga.supabase.co',   // z. B. https://abcdefgh.supabase.co
  supabaseKey: 'sb_publishable_FJrpLFXWqe_v7yIGyMgGDg_gS-VkJrf',   // öffentlicher Schlüssel (anon / publishable)

  // Haltestellen (Reihenfolge nicht ändern, solange Anmeldungen bestehen)
  hin:   ['Grundschule, Oberried', 'Weilersbacher Weg, Oberried', 'Sonne, Kirchzarten'],
  hinOffset: [-15, -10, 0],   // Minuten relativ zur Abfahrtszeit im Kalender
  rueck: ['Kreisverkehr, Zarten', 'Grundschule, Kirchzarten', 'Weilersbacher Weg, Oberried', 'Grundschule, Oberried'],

  // Angaben für Impressum und Datenschutz (vom Vorstand zu ergänzen)
  verein: {
    name: 'Narrengilde Oberried 1949 e.V.',
    adresse: '',
    vertreten: '',
    register: '',
    kontakt: '',
    hoster: 'GitHub Pages'
  }
};
