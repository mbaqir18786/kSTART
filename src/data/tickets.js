/**
 * KickStart 2027 — Official Ticket Passes
 * Three core interview tracks offered by Alumni Cell KJSSE:
 * 1. Technical Interview
 * 2. Non-Technical Interview
 * 3. Mock Interview
 *
 * NOTE: Prices are configurable defaults for development / testing.
 * The backend server strictly recalculates and validates all totals.
 */
export const TICKETS = [
  {
    id: 'tech',
    name: 'Technical Interview',
    price: 1, // Trial price: ₹1
    desc: 'Deep-dive domain interview with alumni engineers covering Data Structures, Algorithms, System Design & Core Branch Concepts.',
    tags: 'Core / Tech Domains',
    badge: 'Popular',
    icon: '💻'
  },
  {
    id: 'non-tech',
    name: 'Non-Technical Interview',
    price: 2, // Trial price: ₹2
    desc: 'Managerial & HR round preparation focusing on behavioral questions, case studies, situational judgment and leadership scenarios.',
    tags: 'Consulting / Product / HR',
    badge: 'Essential',
    icon: '📊'
  },
  {
    id: 'mock',
    name: 'Mock Interview',
    price: 3, // Trial price: ₹3
    desc: 'Full-simulation trial interview with real-time alumni feedback, scorecards, resume vetting and body language review.',
    tags: 'Aptitude + Simulation + GD',
    badge: 'Recommended',
    icon: '🎯'
  }
];

export const TICKET_MAP = Object.fromEntries(TICKETS.map(t => [t.id, t]));
