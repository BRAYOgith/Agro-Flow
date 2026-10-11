const DISPOSABLE_DOMAINS = new Set<string>([
  '10minutemail.com',
  '10minutemail.net',
  '10minmail.com',
  '20minutemail.com',
  'airmail.news',
  'anonymbox.com',
  'binkmail.com',
  'bio-muesli.net',
  'bobmail.info',
  'burntmail.com',
  'cachedot.net',
  'chacuo.net',
  'crazymailing.com',
  'curryrasa.com',
  'cust.in',
  'dayrep.com',
  'discard.email',
  'discardmail.com',
  'dispostable.com',
  'drdrb.net',
  'email-temp.com',
  'emailfake.com',
  'emailondeck.com',
  'emailtemporanea.net',
  'fakemail.net',
  'fakemailgenerator.com',
  'fastmail.fm',
  'filzmail.com',
  'fleckens.hu',
  'getairmail.com',
  'getnada.com',
  'gishpuppy.com',
  'guerrillamail.biz',
  'guerrillamail.block',
  'guerrillamail.com',
  'guerrillamail.de',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamailblock.com',
  'haltospam.com',
  'inboxkitten.com',
  'jetable.org',
  'kasmail.com',
  'koszmail.pl',
  'link2mail.net',
  'maildrop.cc',
  'mailcatch.com',
  'maileater.com',
  'mailexpire.com',
  'mailinator.com',
  'mailinator.net',
  'mailinator2.com',
  'mailnesia.com',
  'mailnull.com',
  'mailseal.de',
  'mailslurp.com',
  'mailtemp.net',
  'mailtothis.com',
  'mohmal.com',
  'mytrashmail.com',
  'mytempemail.com',
  'nada.ltd',
  'nada.software',
  'nepwk.com',
  'nomail.xl.cx',
  'nospam.ze.tc',
  'nowmymail.com',
  'oneoffmail.com',
  'onewaymail.com',
  'owlpic.com',
  'pookmail.com',
  'proxymail.eu',
  'rcpt.at',
  'sharklasers.com',
  'shieldmail.org',
  'shortmail.com',
  'sofort-mail.de',
  'spambog.com',
  'spambox.us',
  'spamcannibal.org',
  'spamcon.org',
  'spamcorptastic.com',
  'spamday.com',
  'spamevader.com',
  'spamfree24.org',
  'spamgourmet.com',
  'spamhole.com',
  'spaml.com',
  'spamspot.com',
  'superrito.com',
  'suremail.info',
  'tafmail.com',
  'teewars.org',
  'temp-mail.org',
  'temp-mail.ru',
  'tempail.com',
  'tempe-mail.com',
  'tempinbox.com',
  'tempmail.address.com',
  'tempmail.com',
  'tempmail.de',
  'tempmail.net',
  'tempmail2.com',
  'tempmaildisposable.com',
  'temporaryemail.net',
  'temporaryforwarding.com',
  'temporaryinbox.com',
  'throwawaymail.com',
  'trash-mail.at',
  'trash-mail.com',
  'trashmail.at',
  'trashmail.com',
  'trashmail.io',
  'trashmail.me',
  'trashmail.net',
  'trashmailer.com',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
  'ypmail.com',
  'zippymail.info'
]);

export function isDisposableEmail(email: string | null | undefined): boolean {
  if (!email || typeof email !== 'string') return false;

  const trimmed = email.trim().toLowerCase();
  const atIndex = trimmed.lastIndexOf('@');
  if (atIndex === -1 || atIndex === trimmed.length - 1) return false;

  const domain = trimmed.substring(atIndex + 1);

  if (DISPOSABLE_DOMAINS.has(domain)) {
    return true;
  }

  const parts = domain.split('.');
  if (parts.length > 2) {
    const parentDomain = parts.slice(-2).join('.');
    if (DISPOSABLE_DOMAINS.has(parentDomain)) {
      return true;
    }
  }

  return false;
}

export function validateEnterpriseEmail(email: string | null | undefined): {
  valid: boolean;
  error?: string;
} {
  if (!email || typeof email !== 'string') {
    return { valid: false, error: 'Email address is required.' };
  }

  const trimmed = email.trim();
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

  if (!emailRegex.test(trimmed)) {
    return { valid: false, error: 'Invalid email address format.' };
  }

  if (isDisposableEmail(trimmed)) {
    return {
      valid: false,
      error: 'Temporary and disposable email addresses are prohibited for security and audit integrity.',
    };
  }

  return { valid: true };
}
