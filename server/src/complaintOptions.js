const departmentFor = require('../../shared/departments.json');
const categories = Object.keys(departmentFor);
const departments = Object.values(departmentFor);

module.exports = { departmentFor, categories, departments };
