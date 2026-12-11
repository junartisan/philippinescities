export type ServiceDirectoryItem = {
  name: string;
  search: string;
};

export type ServiceDirectoryGroup = {
  title: string;
  items: ServiceDirectoryItem[];
};

export type ServiceDirectoryPillar = {
  slug: string;
  number: number;
  title: string;
  shortTitle: string;
  description: string;
  groups: ServiceDirectoryGroup[];
};

const item = (name: string, search = name): ServiceDirectoryItem => ({
  name,
  search,
});

export const serviceDirectoryPillars: ServiceDirectoryPillar[] = [
  {
    slug: "home-maintenance-repair-trades",
    number: 1,
    title: "Home Maintenance, Repair & Trades",
    shortTitle: "Home Maintenance",
    description:
      "On-demand handyman, repair, and property upkeep services for homes and condos.",
    groups: [
      {
        title: "Cooling & Appliances",
        items: [
          item("Aircon cleaning/repair", "aircon cleaning repair"),
          item("Refrigerator/washing machine repair", "appliance repair"),
          item("Small appliance fixing", "appliance repair"),
        ],
      },
      {
        title: "Utilities & Structure",
        items: [
          item("Residential electricians", "electrician"),
          item("Plumbers", "plumber"),
          item("Leak/roof repair", "roof repair"),
          item("Carpentry", "carpentry"),
          item("House painting", "house painting"),
          item("Locksmiths", "locksmith"),
        ],
      },
      {
        title: "Property Upkeep",
        items: [
          item("Deep house/condo cleaning", "house cleaning"),
          item("Post-construction cleanup", "post construction cleaning"),
          item("Pest control/termite treatment", "pest control"),
          item("Gardening/landscaping", "landscaping"),
          item("Solar panel maintenance", "solar panel maintenance"),
        ],
      },
    ],
  },
  {
    slug: "household-staff-care-errands",
    number: 2,
    title: "Household Staff, Care & Errands",
    shortTitle: "Household & Care",
    description:
      "Trusted household help, family care, pet services, and personal errand support.",
    groups: [
      {
        title: "Domestic Manpower",
        items: [
          item("Live-in/stay-out kasambahay (housekeepers)", "housekeeper kasambahay"),
          item("Family cooks", "family cook"),
          item("Personal drivers", "personal driver"),
          item("Laundry pickup/delivery", "laundry pickup delivery"),
        ],
      },
      {
        title: "Family & Elder Care",
        items: [
          item("Babysitters/nannies (yaya)", "babysitter nanny yaya"),
          item("Licensed private-duty nurses/caregivers for seniors", "caregiver nurse"),
          item("Postpartum doulas", "postpartum doula"),
        ],
      },
      {
        title: "Pet Care",
        items: [
          item("Mobile pet grooming", "pet grooming"),
          item("Pet sitting/boarding", "pet sitting boarding"),
          item("Dog walking", "dog walking"),
          item("Home-service veterinary visits", "veterinarian home service"),
        ],
      },
      {
        title: "Personal Errands",
        items: [
          item("Pabili / grocery runners", "pabili grocery runner"),
          item("Government agency liaison runners (PSA, LTO, DFA, Pag-IBIG, SSS)", "liaison services"),
          item("Moving/lipat-bahay helpers", "lipat bahay moving"),
        ],
      },
    ],
  },
  {
    slug: "health-beauty-personal-wellness",
    number: 3,
    title: "Health, Beauty & Personal Wellness",
    shortTitle: "Health & Wellness",
    description:
      "Medical, therapy, beauty, and fitness services for everyday personal wellness.",
    groups: [
      {
        title: "Medical & Dental (Outpatient)",
        items: [
          item("General practitioners", "general practitioner"),
          item("Dentists", "dentist"),
          item("Pediatricians", "pediatrician"),
          item("OB-GYNs", "ob gyn"),
          item("Eye clinics/optometrists", "optometrist eye clinic"),
          item("Home-service lab/blood extraction", "home service laboratory"),
        ],
      },
      {
        title: "Therapy & Rehab",
        items: [
          item("Physical therapy", "physical therapy"),
          item("Occupational therapy", "occupational therapy"),
          item("Speech therapy", "speech therapy"),
          item("Mental health counseling/psychologists", "psychologist counseling"),
        ],
      },
      {
        title: "Beauty & Grooming",
        items: [
          item("Barbershops", "barbershop"),
          item("Hair salons", "hair salon"),
          item("Nail care", "nail salon"),
          item("Facial/dermatology clinics", "dermatology facial clinic"),
          item("Lash/brow studios", "lash brow studio"),
          item("Home-service makeup artists", "makeup artist"),
        ],
      },
      {
        title: "Body & Fitness",
        items: [
          item("Home-service massage/hilot", "massage hilot"),
          item("Spas", "spa"),
          item("Personal fitness trainers", "personal trainer"),
          item("Yoga/Pilates instructors", "yoga pilates instructor"),
          item("Sports coaches (e.g., swimming, tennis, pickleball)", "sports coach"),
        ],
      },
    ],
  },
  {
    slug: "personal-transport-vehicle-care-travel",
    number: 4,
    title: "Personal Transport, Vehicle Care & Travel",
    shortTitle: "Transport & Travel",
    description:
      "Vehicle care, mobility rentals, and personal travel services for getting around.",
    groups: [
      {
        title: "Vehicle Maintenance",
        items: [
          item("Auto mechanics", "auto mechanic"),
          item("Vulcanizing/tire repair", "vulcanizing tire repair"),
          item("Motorcycle/e-bike repair", "motorcycle repair"),
          item("Mobile car wash/detailing", "car wash detailing"),
          item("Car aircon/tint shops", "car aircon tint"),
        ],
      },
      {
        title: "Mobility & Rentals",
        items: [
          item("Self-drive car rentals", "car rental"),
          item("Van rentals with driver", "van rental with driver"),
          item("Airport transfers", "airport transfer"),
          item("LTO emission/registration assistance", "LTO registration assistance"),
        ],
      },
      {
        title: "Personal Travel",
        items: [
          item("Local tour guides", "tour guide"),
          item("Island-hopping/adventure boatmen", "island hopping boat"),
          item("Custom family itinerary planners", "travel planner"),
        ],
      },
    ],
  },
  {
    slug: "personal-coaching-tutoring-skill-mastery",
    number: 5,
    title: "Personal Coaching, Tutoring & Skill Mastery",
    shortTitle: "Coaching & Tutoring",
    description:
      "Academic tutors, skill coaches, and personal mentors for learning and growth.",
    groups: [
      {
        title: "Academic Support",
        items: [
          item("K–12 subject tutors", "tutor"),
          item("College entrance exam (UPCAT/ACET/DCAT) reviewers", "college entrance exam review"),
          item("Thesis/research editors", "thesis editor"),
        ],
      },
      {
        title: "Languages & Arts",
        items: [
          item("English/foreign language tutors", "language tutor"),
          item("Music lessons (piano, guitar, voice)", "music lessons"),
          item("Art/craft workshops", "art workshop"),
        ],
      },
      {
        title: "Life & Career Coaching",
        items: [
          item("1-on-1 career/resume coaches", "career coach resume"),
          item("Public speaking mentors", "public speaking coach"),
          item("Personal finance/budgeting coaches", "financial coach"),
          item("Driving instructors", "driving instructor"),
        ],
      },
    ],
  },
  {
    slug: "tech-gadgets-personal-digital-help",
    number: 6,
    title: "Tech, Gadgets & Personal Digital Help",
    shortTitle: "Tech & Gadgets",
    description:
      "Device repair, home tech setup, and personal digital/print support.",
    groups: [
      {
        title: "Device Repair",
        items: [
          item("Smartphone screen/battery replacement", "phone repair"),
          item("Laptop/PC repair", "laptop repair"),
          item("Data recovery", "data recovery"),
          item("Gaming console servicing", "gaming console repair"),
        ],
      },
      {
        title: "Home Tech Setup",
        items: [
          item("Wi-Fi mesh/router optimization", "wifi router setup"),
          item("Home CCTV installation", "CCTV installation"),
          item("Smart-home device setup", "smart home setup"),
        ],
      },
      {
        title: "Personal Creative & Print",
        items: [
          item("Custom invitation/tarpaulin printing", "printing tarpaulin invitation"),
          item("Photo restoration", "photo restoration"),
          item("Framing", "framing"),
          item("Personal document encoding", "document encoding"),
        ],
      },
    ],
  },
  {
    slug: "personal-legal-financial-life-milestones",
    number: 7,
    title: "Personal Legal, Financial & Life Milestones",
    shortTitle: "Legal & Milestones",
    description:
      "Legal, financial, and event services for important personal milestones.",
    groups: [
      {
        title: "Legal & Documentation",
        items: [
          item("Notaries public", "notary public"),
          item("Affidavit preparation", "affidavit preparation"),
          item("Real estate title transfer/apostille assistance", "title transfer apostille"),
          item("Family/estate lawyers", "family lawyer estate lawyer"),
        ],
      },
      {
        title: "Personal Finance & Protection",
        items: [
          item("Individual tax filing (freelancers/professionals)", "tax filing"),
          item("Life/health/car insurance agents", "insurance agent"),
          item("SSS/Pag-IBIG voluntary contribution assistance", "SSS Pag-IBIG assistance"),
        ],
      },
      {
        title: "Events & Celebrations",
        items: [
          item("Birthday/wedding coordinators", "event coordinator wedding"),
          item("Home catering/food trays", "catering food trays"),
          item("Cake artists", "cake artist"),
          item("Event stylists", "event stylist"),
          item("Portrait/event photographers", "photographer"),
        ],
      },
    ],
  },
  {
    slug: "tailoring-alterations-specialty-repairs",
    number: 8,
    title: "Tailoring, Alterations & Specialty Repairs",
    shortTitle: "Tailoring & Repairs",
    description:
      "Specialty repair and custom services for clothing, accessories, and personal gear.",
    groups: [
      {
        title: "Apparel & Footwear",
        items: [
          item("Mananahi (dressmakers/tailors)", "tailor dressmaker"),
          item("Clothing alterations", "clothing alterations"),
          item("Shoe/bag repair and restoration", "shoe bag repair"),
          item("Gown/barong rentals", "gown barong rental"),
        ],
      },
      {
        title: "Home & Gear",
        items: [
          item("Upholstery repair", "upholstery repair"),
          item("Watch/jewelry repair", "watch jewelry repair"),
          item("Bicycle/sports gear servicing", "bicycle repair sports gear"),
        ],
      },
    ],
  },
];

export const serviceDirectoryItemCount = serviceDirectoryPillars.reduce(
  (count, pillar) =>
    count + pillar.groups.reduce((groupCount, group) => groupCount + group.items.length, 0),
  0,
);
