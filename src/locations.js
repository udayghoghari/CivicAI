export const emptyLocation = {
  city: '',
  customCity: '',
  area: '',
  customArea: '',
  sector: '',
  customSector: '',
};

export const maharashtraAreas = {
  Ahilyanagar: [],
  Akola: ['Gorakshan Road', 'Malkapur', 'Ramdaspeth'],
  Amravati: ['Badnera', 'Camp', 'Rajapeth', 'Walgaon Road'],
  Bhiwandi: [],
  Chandrapur: [],
  'Chhatrapati Sambhajinagar': ['CIDCO', 'Garkheda', 'Osmanpura', 'Waluj'],
  Dhule: [],
  Ichalkaranji: [],
  Jalgaon: ['Mehrun', 'MIDC', 'Ramanand Nagar', 'Shivaji Nagar'],
  Jalna: [],
  'Kalyan-Dombivli': [],
  Kolhapur: ['Ichalkaranji Road', 'Kadamwadi', 'Laxmipuri', 'Rajarampuri', 'Shahupuri'],
  Latur: ['Ausa Road', 'MIDC', 'Shivaji Nagar'],
  Malegaon: [],
  'Mira-Bhayandar': [],
  Mumbai: ['Andheri', 'Bandra', 'Borivali', 'Dadar', 'Goregaon', 'Kurla', 'Powai', 'Vikhroli'],
  Nagpur: ['Dharampeth', 'Manish Nagar', 'Mahal', 'Mihan', 'Nandanvan', 'Sadar'],
  'Nanded-Waghala': ['Bhagya Nagar', 'CIDCO', 'Shivaji Nagar', 'Vazirabad'],
  Nashik: ['Cidco', 'College Road', 'Gangapur Road', 'Indira Nagar', 'Panchavati', 'Satpur'],
  'Navi Mumbai': ['Airoli', 'Belapur', 'Ghansoli', 'Kharghar', 'Nerul', 'Vashi'],
  Panvel: [],
  Parbhani: [],
  'Pimpri-Chinchwad': [],
  Pune: ['Aundh', 'Baner', 'Hadapsar', 'Hinjawadi', 'Kothrud', 'Pimpri', 'Shivajinagar', 'Viman Nagar'],
  'Sangli-Miraj-Kupwad': ['Kupwad', 'Miraj', 'Vishrambag'],
  Solapur: ['Akkalkot Road', 'Jule Solapur', 'Majrewadi', 'Saat Rasta'],
  Thane: ['Ghodbunder Road', 'Kalwa', 'Kopri', 'Majiwada', 'Naupada', 'Wagle Estate'],
  Ulhasnagar: [],
  'Vasai-Virar': [],
};

export const maharashtraCities = Object.keys(maharashtraAreas);

export const khargharSectors = Array.from({ length: 46 }, (_, index) => `Sector ${index + 1}`);

// Changing the city makes the previous locality and sector invalid.
export function updateFormField(fields, name, value) {
  const next = { ...fields, [name]: value };
  if (name === 'city') {
    next.area = '';
    next.customArea = '';
  }
  if (name === 'city' || name === 'area') {
    next.sector = '';
    next.customSector = '';
  }
  return next;
}

function selectedValue(choice, custom) {
  if (choice === '__custom__') return custom.trim();
  return choice === '__none__' ? '' : choice;
}

export function locationForSubmit(fields) {
  return {
    city: selectedValue(fields.city, fields.customCity),
    area: selectedValue(fields.area, fields.customArea),
    sector: selectedValue(fields.sector, fields.customSector),
  };
}
