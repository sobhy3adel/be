import { QuestionBank } from '../types/exam';

function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

const FENNEC_SVG = svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 220" width="360" height="220">
  <rect width="360" height="220" rx="16" fill="#FEF3C7"/>
  <path d="M0 175 Q90 155 180 170 T360 165 L360 220 L0 220 Z" fill="#F59E0B" opacity="0.35"/>
  <circle cx="300" cy="48" r="24" fill="#FBBF24"/>
  <!-- Ears -->
  <polygon points="130,115 95,35 162,88" fill="#FDE68A" stroke="#B45309" stroke-width="3"/>
  <polygon points="132,108 106,50 154,88" fill="#FCA5A5"/>
  <polygon points="230,115 265,35 198,88" fill="#FDE68A" stroke="#B45309" stroke-width="3"/>
  <polygon points="228,108 254,50 206,88" fill="#FCA5A5"/>
  <!-- Head -->
  <ellipse cx="180" cy="128" rx="52" ry="42" fill="#FDE68A" stroke="#B45309" stroke-width="3"/>
  <!-- Eyes & Nose -->
  <circle cx="160" cy="122" r="6" fill="#1E293B"/>
  <circle cx="200" cy="122" r="6" fill="#1E293B"/>
  <circle cx="158" cy="120" r="2" fill="#FFFFFF"/>
  <circle cx="198" cy="120" r="2" fill="#FFFFFF"/>
  <polygon points="174,140 186,140 180,149" fill="#1E293B"/>
  <text x="180" y="202" font-family="Arial, sans-serif" font-size="14" font-weight="bold" text-anchor="middle" fill="#78350F">Desert Animal — Fennec Fox</text>
</svg>
`);

const DIGESTIVE_SVG = svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 220" width="360" height="220">
  <rect width="360" height="220" rx="16" fill="#EFF6FF"/>
  <!-- Esophagus -->
  <rect x="168" y="25" width="24" height="58" rx="8" fill="#FCA5A5" stroke="#B91C1C" stroke-width="2.5"/>
  <!-- Stomach -->
  <path d="M175,83 C140,85 128,125 162,138 C196,150 224,126 212,96 C206,84 192,82 175,83 Z" fill="#F87171" stroke="#991B1B" stroke-width="2.5"/>
  <!-- Intestine -->
  <rect x="148" y="148" width="66" height="36" rx="12" fill="#FDBA74" stroke="#C2410C" stroke-width="2.5"/>
  <!-- Labels -->
  <line x1="192" y1="50" x2="255" y2="42" stroke="#1E293B" stroke-width="1.5"/>
  <text x="260" y="46" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#1E293B">A (Esophagus)</text>
  <line x1="214" y1="110" x2="255" y2="105" stroke="#1E293B" stroke-width="1.5"/>
  <text x="260" y="109" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#1E293B">B (Stomach)</text>
  <line x1="214" y1="166" x2="255" y2="166" stroke="#1E293B" stroke-width="1.5"/>
  <text x="260" y="170" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#1E293B">C (Intestine)</text>
</svg>
`);

const CIRCUIT_SVG = svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 220" width="360" height="220">
  <rect width="360" height="220" rx="16" fill="#F8FAFC"/>
  <rect x="70" y="45" width="220" height="120" rx="10" fill="none" stroke="#0F172A" stroke-width="3.5"/>
  <!-- Battery -->
  <rect x="52" y="88" width="36" height="36" rx="6" fill="#DBEAFE" stroke="#1D4ED8" stroke-width="2.5"/>
  <text x="70" y="111" font-family="Arial, sans-serif" font-size="13" font-weight="bold" text-anchor="middle" fill="#1E3A8A">+ -</text>
  <!-- Bulb -->
  <circle cx="290" cy="106" r="20" fill="#FEF08A" stroke="#CA8A04" stroke-width="2.5"/>
  <path d="M282,106 Q290,94 298,106" fill="none" stroke="#CA8A04" stroke-width="2"/>
  <!-- Switch -->
  <rect x="150" y="34" width="60" height="22" rx="4" fill="#E2E8F0"/>
  <line x1="154" y1="45" x2="198" y2="26" stroke="#DC2626" stroke-width="3.5" stroke-linecap="round"/>
  <circle cx="154" cy="45" r="4" fill="#0F172A"/>
  <circle cx="204" cy="45" r="4" fill="#0F172A"/>
  <text x="180" y="198" font-family="Arial, sans-serif" font-size="13" font-weight="bold" text-anchor="middle" fill="#334155">Simple Circuit Diagram (Open Switch)</text>
</svg>
`);

const ENERGY_PENDULUM_SVG = svgToDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 220" width="360" height="220">
  <rect width="360" height="220" rx="16" fill="#ECFDF5"/>
  <path d="M50,165 Q180,35 310,165" fill="none" stroke="#10B981" stroke-width="3" stroke-dasharray="6 4"/>
  <!-- Ball A (Top) -->
  <circle cx="180" cy="80" r="18" fill="#EF4444" stroke="#991B1B" stroke-width="2.5"/>
  <text x="180" y="85" font-family="Arial, sans-serif" font-size="13" font-weight="bold" text-anchor="middle" fill="#FFFFFF">A</text>
  <!-- Ball B (Bottom) -->
  <circle cx="295" cy="152" r="18" fill="#3B82F6" stroke="#1E40AF" stroke-width="2.5"/>
  <text x="295" y="157" font-family="Arial, sans-serif" font-size="13" font-weight="bold" text-anchor="middle" fill="#FFFFFF">B</text>
  <text x="180" y="202" font-family="Arial, sans-serif" font-size="13" font-weight="bold" text-anchor="middle" fill="#065F46">Ball Moving on a Curved Track (Top = A, Bottom = B)</text>
</svg>
`);

export const EMBEDDED_FALLBACK_METADATA = {
  subtitle: 'Grade 4 Science — Curriculum Bank',
  lastUpdated: new Date().toLocaleDateString(),
};

export const EMBEDDED_FALLBACK_BANK: QuestionBank = {
  'Unit 1: Living Systems & Adaptation': {
    'Concept 1.1: Adaptation & Survival': {
      'Lesson 1: Structural & Behavioral Adaptation': [
        {
          id: 'u1c1l1_1',
          type: 'choose',
          difficulty: 'Easy',
          question: 'Which adaptation helps the polar bear stay warm in icy habitats?',
          options: ['Long ears', 'Thick white fur and fat layer', 'Sandy-colored skin', 'Broad flat leaves'],
          answer: 'Thick white fur and fat layer',
        },
        {
          id: 'u1c1l1_2',
          type: 'choose',
          difficulty: 'Medium',
          question: 'The fennec fox pants like a dog to:',
          options: ['Store extra water', 'Cool its body temperature', 'Camouflage in snow', 'Swim faster'],
          answer: 'Cool its body temperature',
        },
        {
          id: 'u1c1l1_3',
          type: 'Choose all',
          difficulty: 'Medium',
          question: 'Select ALL examples of structural adaptations in animals:',
          options: ['Thick fur of arctic fox', 'Bird migration in winter', 'Webbed feet of ducks', 'Sharp teeth of lions'],
          answers: ['Thick fur of arctic fox', 'Webbed feet of ducks', 'Sharp teeth of lions'],
          answer: 'Thick fur of arctic fox / Webbed feet of ducks / Sharp teeth of lions',
        },
        {
          id: 'u1c1l1_4',
          type: '√ or X',
          difficulty: 'Easy',
          question: 'The chameleon changing its skin color to hide from predators is a structural adaptation.',
          answer: 'X',
        },
        {
          id: 'u1c1l1_5',
          type: 'Complete',
          difficulty: 'Easy',
          question: 'A change in the body structure of a living organism to survive is called .............. adaptation.',
          answer: 'structural',
        },
        {
          id: 'u1c1l1_6',
          type: 'Give Reason',
          difficulty: 'Medium',
          question: 'The fennec fox has extra-large ears.',
          answer: 'To lose excess heat and cool its body in the hot desert, and to hear prey clearly.',
        },
        {
          id: 'u1c1l1_7',
          type: 'What Happens',
          difficulty: 'Medium',
          question: 'A desert lizard stays in direct sunlight all day without finding shade.',
          answer: 'Its body temperature will rise dangerously and it may not survive.',
        },
        {
          id: 'u1c1l1_8',
          type: 'Scientific Term',
          difficulty: 'Easy',
          question: 'A type of adaptation where an animal blends in with its surrounding environment.',
          answer: 'Camouflage',
        },
        {
          id: 'u1c1l1_9',
          type: 'Define',
          difficulty: 'Medium',
          question: 'Adaptation',
          answer: 'A characteristic that helps a living organism survive and reproduce in its ecosystem.',
        },
        {
          id: 'u1c1l1_10',
          type: 'Look and answer',
          difficulty: 'Easy',
          question: 'Look at the desert animal shown. Mention ONE structural adaptation that helps it cool its body.',
          answer: 'Extra-large ears that radiate heat away from its body.',
          image: FENNEC_SVG,
        },
      ],
      'Lesson 2: Digestive & Respiratory Systems': [
        {
          id: 'u1c1l2_1',
          type: 'choose',
          difficulty: 'Easy',
          question: 'Which organ mixes food with digestive acid and juices to break it down into soupy liquid?',
          options: ['Esophagus', 'Stomach', 'Trachea', 'Lungs'],
          answer: 'Stomach',
        },
        {
          id: 'u1c1l2_2',
          type: 'Complete',
          difficulty: 'Medium',
          question: 'During inhalation, the diaphragm muscle contracts and moves ..............',
          answer: 'downward',
        },
        {
          id: 'u1c1l2_3',
          type: '√ or X',
          difficulty: 'Easy',
          question: 'Fish use lungs to breathe dissolved oxygen in water.',
          answer: 'X',
        },
        {
          id: 'u1c1l2_4',
          type: 'Scientific Term',
          difficulty: 'Medium',
          question: 'A long muscular tube that pushes chewed food from the throat down into the stomach.',
          answer: 'Esophagus',
        },
        {
          id: 'u1c1l2_5',
          type: 'Answer The Following',
          difficulty: 'Medium',
          question: 'Compare inhalation and exhalation in terms of diaphragm movement and chest size.',
          answer: 'In inhalation, the diaphragm moves down and chest expands; in exhalation, the diaphragm moves up and chest contracts.',
        },
        {
          id: 'u1c1l2_6',
          type: 'Look and answer',
          difficulty: 'Medium',
          question: 'Identify organ B in the diagram and state its main role in digestion.',
          answer: 'Stomach; it mixes food with acids and digestive juices.',
          image: DIGESTIVE_SVG,
        },
      ],
    },
    'Concept 1.2: Senses at Work': {
      'Lesson 1: Sensory Receptors & Nervous System': [
        {
          id: 'u1c2l1_1',
          type: 'choose',
          difficulty: 'Easy',
          question: 'Which organ is the main control center of the human nervous system?',
          options: ['Heart', 'Brain', 'Stomach', 'Skin'],
          answer: 'Brain',
        },
        {
          id: 'u1c2l1_2',
          type: 'Choose all',
          difficulty: 'Medium',
          question: 'Choose ALL animals that use echolocation to locate objects or prey:',
          options: ['Bats', 'Dolphins', 'Owls', 'Ants'],
          answers: ['Bats', 'Dolphins'],
          answer: 'Bats / Dolphins',
        },
        {
          id: 'u1c2l1_3',
          type: 'Give Reason',
          difficulty: 'Medium',
          question: 'Owls can rotate their heads almost completely around (270 degrees).',
          answer: 'To search for prey in all directions without moving their bodies.',
        },
        {
          id: 'u1c2l1_4',
          type: 'Define',
          difficulty: 'Medium',
          question: 'Reaction Time',
          answer: 'The time taken by an organism to respond to a danger or stimulus.',
        },
      ],
    },
  },
  'Unit 2: Matter, Energy & Motion': {
    'Concept 2.1: Energy & Motion': {
      'Lesson 1: Kinetic & Potential Energy': [
        {
          id: 'u2c1l1_1',
          type: 'choose',
          difficulty: 'Easy',
          question: 'When a roller coaster is at the highest point of the track, it has maximum:',
          options: ['Kinetic energy', 'Potential energy', 'Sound energy', 'Light energy'],
          answer: 'Potential energy',
        },
        {
          id: 'u2c1l1_2',
          type: '√ or X',
          difficulty: 'Easy',
          question: 'Moving objects possess kinetic energy.',
          answer: '√',
        },
        {
          id: 'u2c1l1_3',
          type: 'Complete',
          difficulty: 'Medium',
          question: 'A battery stores .............. energy that converts into electrical energy when connected.',
          answer: 'chemical',
        },
        {
          id: 'u2c1l1_4',
          type: 'What Happens',
          difficulty: 'Medium',
          question: 'You release a stretched rubber band.',
          answer: 'Stored potential energy converts into kinetic energy and the band moves.',
        },
        {
          id: 'u2c1l1_5',
          type: 'Look and answer',
          difficulty: 'Medium',
          question: 'At which position (A or B) does the ball have the greatest potential energy?',
          answer: 'Position A, because it is at the highest elevation above the ground.',
          image: ENERGY_PENDULUM_SVG,
        },
      ],
      'Lesson 2: Electricity & Circuits': [
        {
          id: 'u2c1l2_1',
          type: 'choose',
          difficulty: 'Easy',
          question: 'Which material is a good conductor of electricity?',
          options: ['Plastic', 'Copper', 'Wood', 'Rubber'],
          answer: 'Copper',
        },
        {
          id: 'u2c1l2_2',
          type: 'Choose all',
          difficulty: 'Easy',
          question: 'Select ALL essential components of a simple closed electric circuit:',
          options: ['Battery', 'Connecting wires', 'Light bulb', 'Wooden ruler'],
          answers: ['Battery', 'Connecting wires', 'Light bulb'],
          answer: 'Battery / Connecting wires / Light bulb',
        },
        {
          id: 'u2c1l2_3',
          type: 'Look and answer',
          difficulty: 'Easy',
          question: 'Observe the circuit diagram. Why is the light bulb NOT glowing?',
          answer: 'Because the switch is open, so the electric circuit is incomplete.',
          image: CIRCUIT_SVG,
        },
        {
          id: 'u2c1l2_4',
          type: 'Answer The Following',
          difficulty: 'Hard',
          question: 'Explain why electric wires are made of copper inside and covered with plastic outside.',
          answer: 'Copper is a good conductor that lets electricity flow, while plastic is an insulator that protects us from electric shock.',
        },
      ],
    },
    'Concept 2.2: Speed & Collisions': {
      'Lesson 1: Forces & Collisions': [
        {
          id: 'u2c2l1_1',
          type: 'choose',
          difficulty: 'Medium',
          question: 'If a car travels 120 km in 2 hours, what is its speed?',
          options: ['60 km/h', '240 km/h', '30 km/h', '122 km/h'],
          answer: '60 km/h',
        },
        {
          id: 'u2c2l1_2',
          type: 'Give Reason',
          difficulty: 'Medium',
          question: 'Cars are equipped with airbags and seatbelts.',
          answer: 'To absorb collision energy and protect passengers from severe injury during sudden stops.',
        },
        {
          id: 'u2c2l1_3',
          type: 'Scientific Term',
          difficulty: 'Easy',
          question: 'The distance traveled by an object in a unit of time.',
          answer: 'Speed',
        },
      ],
    },
  },
};
