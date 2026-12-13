/**
 * KickStart 2027 — Official Ticket Passes
 * Synced 1:1 with Vihaya Events ticket tiers (specialPrices).
 */
export const TICKETS = [
  {
    id: 'basic',
    name: 'Basic – Single Interview',
    vihayaName: 'Basic \u2013 Single Interview',
    price: 30,
    desc: 'Aptitude Test + GD + 1 Personal Interview (Core / Tech / Non-Tech)',
    tags: 'Aptitude + GD + 1 PI',
    badge: 'Starter',
    needsDomainChoice: true
  },
  {
    id: 'duo-core-nontech',
    name: 'Duo – Core + Non-Tech',
    vihayaName: 'Duo \u2013 Core + Non-Tech',
    price: 40,
    desc: 'Aptitude Test + GD + 2 Personal Interviews (Core + Non-Tech)',
    tags: 'Aptitude + GD + 2 PI',
    badge: 'Combo',
    needsDomainChoice: false
  },
  {
    id: 'duo-core-tech',
    name: 'Duo – Core + Tech',
    vihayaName: 'Duo \u2013 Core + Tech',
    price: 50,
    desc: 'Aptitude Test + GD + 2 Personal Interviews (Core + Tech)',
    tags: 'Aptitude + GD + 2 PI',
    badge: 'Popular',
    needsDomainChoice: false
  },
  {
    id: 'duo-tech-nontech',
    name: 'Duo – Tech + Non-Tech',
    vihayaName: 'Duo \u2013 Tech + Non-Tech',
    price: 60,
    desc: 'Aptitude Test + GD + 2 Personal Interviews (Tech + Non-Tech)',
    tags: 'Aptitude + GD + 2 PI',
    badge: 'Dual Track',
    needsDomainChoice: false
  },
  {
    id: 'ultimate',
    name: 'Ultimate – All 3 Domains',
    vihayaName: 'Ultimate \u2013 All 3 Domains',
    price: 80,
    desc: 'Aptitude Test + GD + 3 Personal Interviews (Core + Tech + Non-Tech)',
    tags: 'Aptitude + GD + 3 PI',
    badge: 'Best Value',
    needsDomainChoice: false
  }
];

export const TICKET_MAP = Object.fromEntries(TICKETS.map((t) => [t.id, t]));
