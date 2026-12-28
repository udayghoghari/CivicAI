import departmentFor from '../shared/departments.json';

export { departmentFor };
export const categories = Object.keys(departmentFor);
export const departments = Object.values(departmentFor);
