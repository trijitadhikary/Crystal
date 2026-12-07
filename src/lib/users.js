// Hardcoded users (prototype). Every account uses the password "demo".
export const PASSWORD = 'demo';

export const MANAGERS = [
  { id: 'm1', name: 'Alex Morgan', role: 'manager', title: 'Engineering Manager', username: 'alex' },
];

const raw = [
  ['e01', 'Priya Shah', 'Frontend Engineer'],
  ['e02', 'Marcus Lee', 'Backend Engineer'],
  ['e03', 'Sofia Alvarez', 'Product Designer'],
  ['e04', 'Daniel Kim', 'QA Engineer'],
  ['e05', 'Amara Okafor', 'Data Analyst'],
  ['e06', 'Liam O\'Connor', 'DevOps Engineer'],
  ['e07', 'Hana Suzuki', 'Frontend Engineer'],
  ['e08', 'Noah Fischer', 'Backend Engineer'],
  ['e09', 'Isabel Costa', 'Product Manager'],
  ['e10', 'Ethan Brooks', 'Support Engineer'],
  ['e11', 'Zara Ahmed', 'UX Researcher'],
  ['e12', 'Lucas Martin', 'Mobile Engineer'],
  ['e13', 'Mei Chen', 'Data Engineer'],
  ['e14', 'Omar Haddad', 'Security Engineer'],
  ['e15', 'Grace Wilson', 'Technical Writer'],
  ['e16', 'Ravi Patel', 'Backend Engineer'],
  ['e17', 'Chloe Dubois', 'Frontend Engineer'],
  ['e18', 'Jonas Berg', 'QA Engineer'],
  ['e19', 'Aisha Bello', 'Customer Success'],
  ['e20', 'Tom Novak', 'Mobile Engineer'],
];

export const EMPLOYEES = raw.map(([id, name, title]) => ({
  id, name, title, role: 'employee', username: name.split(' ')[0].toLowerCase().replace(/[^a-z]/g, ''),
}));

export const USERS = [...MANAGERS, ...EMPLOYEES];

export const findUser = (username) =>
  USERS.find((u) => u.username === String(username || '').trim().toLowerCase());

export const employeeById = (id) => EMPLOYEES.find((e) => e.id === id);
