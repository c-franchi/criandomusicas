import { resolveGenerationLanguage, type GenerationLanguage } from './generationLanguage.ts';

type Dict = Record<string, [string, string, string]>; // [en, es, it]

// Portuguese source phrase -> translations. Longer phrases first so they replace before fragments.
const PHRASES: Dict = {
  'Sua conta foi criada com sucesso. Agora você pode criar músicas personalizadas e emocionar quem você ama.': ['Your account has been created successfully. Now you can create personalized songs and move the people you love.', 'Tu cuenta se ha creado correctamente. Ahora puedes crear canciones personalizadas y emocionar a quienes amas.', 'Il tuo account è stato creato con successo. Ora puoi creare canzoni personalizzate ed emozionare le persone che ami.'],
  'Que alegria ter você conosco! Você está prestes a criar músicas personalizadas incríveis que vão emocionar pessoas especiais.': ['We are so happy to have you! You are about to create amazing personalized songs that will move special people.', '¡Qué alegría tenerte con nosotros! Estás a punto de crear canciones personalizadas increíbles que emocionarán a personas especiales.', 'Che gioia averti con noi! Stai per creare canzoni personalizzate incredibili che emozioneranno persone speciali.'],
  'Conte a história que você quer transformar em música': ['Tell the story you want to turn into a song', 'Cuenta la historia que quieres convertir en canción', 'Racconta la storia che vuoi trasformare in canzone'],
  'Temos opções para todos os momentos especiais': ['We have options for every special moment', 'Tenemos opciones para todos los momentos especiales', 'Abbiamo opzioni per ogni momento speciale'],
  'Em até 24 horas, sua música estará pronta para emocionar!': ['Within 24 hours, your song will be ready to move hearts!', '¡En hasta 24 horas tu canción estará lista para emocionar!', 'Entro 24 ore la tua canzone sarà pronta per emozionare!'],
  'Músicas românticas para surpreender quem você ama': ['Romantic songs to surprise the one you love', 'Canciones románticas para sorprender a quien amas', 'Canzoni romantiche per sorprendere chi ami'],
  'Homenagens emocionantes para datas especiais': ['Moving tributes for special dates', 'Homenajes emocionantes para fechas especiales', 'Omaggi emozionanti per date speciali'],
  'Jingles e trilhas instrumentais profissionais': ['Professional jingles and instrumental tracks', 'Jingles y pistas instrumentales profesionales', 'Jingle e brani strumentali professionali'],
  'Presentes únicos e inesquecíveis': ['Unique, unforgettable gifts', 'Regalos únicos e inolvidables', 'Regali unici e indimenticabili'],
  'Você recebeu este email porque se cadastrou em nossa plataforma.': ['You received this email because you signed up on our platform.', 'Recibiste este correo porque te registraste en nuestra plataforma.', 'Hai ricevuto questa email perché ti sei registrato sulla nostra piattaforma.'],
  'Você solicitou a redefinição da sua senha na': ['You requested a password reset at', 'Solicitaste restablecer tu contraseña en', 'Hai richiesto la reimpostazione della password su'],
  'Clique no botão abaixo para criar uma nova senha:': ['Click the button below to create a new password:', 'Haz clic en el botón de abajo para crear una nueva contraseña:', 'Clicca sul pulsante qui sotto per creare una nuova password:'],
  'Se o botão não funcionar, copie e cole este link no seu navegador:': ['If the button does not work, copy and paste this link into your browser:', 'Si el botón no funciona, copia y pega este enlace en tu navegador:', 'Se il pulsante non funziona, copia e incolla questo link nel browser:'],
  'Se você não solicitou esta alteração, pode ignorar este email com segurança.': ['If you did not request this change, you can safely ignore this email.', 'Si no solicitaste este cambio, puedes ignorar este correo con seguridad.', 'Se non hai richiesto questa modifica, puoi ignorare questa email.'],
  'Este link expira em 1 hora.': ['This link expires in 1 hour.', 'Este enlace caduca en 1 hora.', 'Questo link scade tra 1 ora.'],
  'Recebemos sua mensagem sobre': ['We received your message about', 'Recibimos tu mensaje sobre', 'Abbiamo ricevuto il tuo messaggio su'],
  'e responderemos em breve!': ['and will reply soon!', '¡y responderemos pronto!', 'e risponderemo presto!'],
  'Nosso tempo médio de resposta é de até 24 horas em dias úteis.': ['Our average response time is up to 24 hours on business days.', 'Nuestro tiempo medio de respuesta es de hasta 24 horas en días hábiles.', 'Il nostro tempo medio di risposta è entro 24 ore nei giorni lavorativi.'],
  'Enquanto isso, você pode explorar nossas músicas de exemplo ou criar sua própria música personalizada!': ['Meanwhile, you can explore our sample songs or create your own personalized song!', '¡Mientras tanto, puedes explorar nuestras canciones de ejemplo o crear tu propia canción personalizada!', 'Nel frattempo puoi ascoltare le nostre canzoni di esempio o creare la tua canzone personalizzata!'],
  'Dúvidas? Estamos aqui para ajudar:': ['Questions? We are here to help:', '¿Dudas? Estamos aquí para ayudarte:', 'Domande? Siamo qui per aiutarti:'],
  'Todos os direitos reservados': ['All rights reserved', 'Todos los derechos reservados', 'Tutti i diritti riservati'],
  'Criar Minha Primeira Música': ['Create My First Song', 'Crear Mi Primera Canción', 'Crea la Mia Prima Canzone'],
  'O que você pode criar:': ['What you can create:', 'Lo que puedes crear:', 'Cosa puoi creare:'],
  'Músicas personalizadas com IA': ['Personalized songs with AI', 'Canciones personalizadas con IA', 'Canzoni personalizzate con IA'],
  'Bem-vindo ao Criando Músicas!': ['Welcome to Criando Músicas!', '¡Bienvenido a Criando Músicas!', 'Benvenuto su Creando Musica!'],
  'Redefinir sua senha - Criando Músicas': ['Reset your password - Criando Músicas', 'Restablece tu contraseña - Criando Músicas', 'Reimposta la password - Creando Musica'],
  'Recebemos sua mensagem!': ['We received your message!', '¡Recibimos tu mensaje!', 'Abbiamo ricevuto il tuo messaggio!'],
  'Bem-vindo à família!': ['Welcome to the family!', '¡Bienvenido a la familia!', 'Benvenuto in famiglia!'],
  'Preencha o Briefing': ['Fill in the Briefing', 'Completa el Briefing', 'Compila il Briefing'],
  'Escolha seu Plano': ['Choose your Plan', 'Elige tu Plan', 'Scegli il tuo Piano'],
  'Receba sua Música': ['Get your Song', 'Recibe tu Canción', 'Ricevi la tua Canzone'],
  'Como Funciona': ['How It Works', 'Cómo Funciona', 'Come Funziona'],
  'Redefinir sua senha': ['Reset your password', 'Restablece tu contraseña', 'Reimposta la password'],
  'Redefinir Senha': ['Reset Password', 'Restablecer Contraseña', 'Reimposta Password'],
  'Sua mensagem:': ['Your message:', 'Tu mensaje:', 'Il tuo messaggio:'],
  'Visitar o Site': ['Visit the Website', 'Visitar el Sitio', 'Visita il Sito'],
  'Olá!': ['Hello!', '¡Hola!', 'Ciao!'],
  'Olá, ': ['Hello, ', 'Hola, ', 'Ciao, '],
};

const IDX: Record<Exclude<GenerationLanguage, 'pt-BR'>, number> = { en: 0, es: 1, it: 2 };

export function emailLanguage(...candidates: unknown[]): GenerationLanguage {
  return resolveGenerationLanguage(...candidates);
}

/** Translates a Portuguese email (HTML or subject) to the target language. Italian also gets the Italian brand and site. */
export function localizeEmail(text: string, language: unknown): string {
  const lang = resolveGenerationLanguage(language);
  if (lang === 'pt-BR') return text;
  const i = IDX[lang];
  const keys = Object.keys(PHRASES).sort((a, b) => b.length - a.length);
  let out = text;
  for (const k of keys) out = out.split(k).join(PHRASES[k][i]);
  out = out.replace(/lang="pt-BR"/g, `lang="${lang}"`);
  if (lang === 'it') {
    out = out.replace(/Criando Músicas/g, 'Creando Musica')
      .replace(/https:\/\/(criandomusicas\.lovable\.app|criandomusicas\.com\.br|www\.criandomusicas\.com\.br)/g, 'https://creandomusica.it');
  }
  return out;
}
