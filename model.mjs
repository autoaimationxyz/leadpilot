// Multinomial naive Bayes. Each row is one short, labelled business description.
const examples = {
  Logistics: [
    "integrated logistics provider supply chain solutions warehousing courier parcel delivery",
    "last mile shipping distribution order fulfillment logistics and returns",
    "ecommerce fulfillment centers inventory storage parcel delivery services",
    "trucking transportation logistics warehouse management supply chain",
    "global logistics supply chain visibility transportation and delivery",
  ],
  Freight: [
    "international freight forwarding ocean cargo air freight customs brokerage",
    "freight shipping truckload freight carriers shippers and brokers",
    "air cargo transport shipping freight logistics forwarding",
    "container shipping ocean freight maritime routes freight forwarders",
    "freight forwarding supply chain platform and customs clearance",
  ],
  Distribution: [
    "wholesale distribution network distributor suppliers and retailers",
    "wholesale distributor industrial supplies parts distribution",
    "distribution business wholesale products manufacturers inventory",
    "regional distribution channels wholesale retailers suppliers",
    "distributor of industrial components wholesale distribution network",
  ],
  Software: [
    "cloud software suite for business teams tools productivity sales marketing",
    "artificial intelligence models research developer API applications",
    "software development cloud infrastructure platform data and analytics",
    "business software CRM marketing sales tools and automation",
    "technology platform apps software teams collaboration",
  ],
  Retail: [
    "online shopping fashion clothing shop products collections",
    "shop online deals buy shoes apparel store accessories",
    "retail stores shopping products brands online sales",
    "discover collections clothing and home goods shop now",
    "fashion marketplace retail brand apparel store",
  ],
  Finance: [
    "financial services loans credit cards banking payments",
    "payment processing infrastructure online payments financial platform",
    "bank lending mortgages finance savings accounts",
    "digital banking cards insurance investment services",
    "payments platform money transfers financial products",
  ],
};
const tokens = (text) =>
  text
    .toLowerCase()
    .match(/[a-z]{3,}/g)
    ?.filter(
      (t) => !["and", "the", "for", "with", "our", "your", "from"].includes(t),
    ) || [];
const vocabulary = new Set();
const classes = Object.entries(examples).map(([name, docs]) => {
  const words = tokens(docs.join(" ")),
    freq = new Map();
  for (const w of words) {
    vocabulary.add(w);
    freq.set(w, (freq.get(w) || 0) + 1);
  }
  return { name, freq, n: words.length };
});
export function classify(text) {
  const words = [...new Set(tokens(text))].filter((t) => vocabulary.has(t));
  const result = classes
    .map(({ name, freq, n }) => ({
      name,
      log: words.reduce(
        (sum, w) =>
          sum +
          Math.log(((freq.get(w) || 0) + 0.3) / (n + 0.3 * vocabulary.size)),
        0,
      ),
      terms: words.filter((w) => freq.has(w)),
    }))
    .sort((a, b) => b.log - a.log);
  const best = result[0];
  return best.terms.length >= 2 && best.log - result[1].log > 0.65
    ? best.name
    : "Unknown";
}
const topics = [
  [/freight forwarding/i, "freight forwarding", "routes and shipment volumes"],
  [/supply chain/i, "supply chain services", "shipping needs and account size"],
  [/warehousing|fulfillment/i, "fulfillment", "order volume and storage needs"],
  [/logistics/i, "logistics", "service areas and shipment volume"],
  [/freight/i, "freight", "lanes and shipment volumes"],
  [/distribution/i, "distribution", "territory and purchasing volume"],
  [/payments?/i, "payments", "transaction volume and integration needs"],
  [
    /cloud software|software suite/i,
    "business software",
    "team size and software needs",
  ],
  [/artificial intelligence|\bAI\b/i, "AI", "use case and deployment needs"],
  [/banking/i, "banking", "business size and service needs"],
  [/shopping|apparel/i, "retail", "buyer profile and product interest"],
];
export function compose({ company, role, hiring }, text) {
  const [, topic, signals] = topics.find(([r]) => r.test(text)) || [
    null,
    null,
    "account fit and buying intent",
  ];
  const focus = /sales|revenue|business development/i.test(role)
    ? "which enquiries deserve a call first"
    : /operations|ops/i.test(role)
      ? "how to route new enquiries to the right rep"
      : "where your team should spend its time";
  const subject =
    (topic ? "Qualifying " + topic + " enquiries" : "Inbound leads") +
    " at " +
    company;
  const opener = topic
    ? "When a prospect asks " +
      company +
      " about " +
      topic +
      ", how do you decide " +
      focus +
      "?"
    : "At " + company + ", how do you decide " + focus + "?";
  const why = hiring
    ? "As you expand sales operations, a shared scoring process could help new reps get started. "
    : "";
  return {
    subject,
    body:
      opener +
      "\n\n" +
      why +
      "LeadPilot checks public company information and explains each score. We could tailor the review to " +
      signals +
      " so your team can see what still needs confirming.\n\nWould it be useful if I walked you through one example next week?",
  };
}
