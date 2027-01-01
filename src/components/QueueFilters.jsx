import { departments } from '../complaintOptions';
import { useLanguage } from '../Language';
import '../styles/queue.css';

const rank = { High: 3, Medium: 2, Low: 1 };
const deadline = item => item.dueAt ? Date.parse(item.dueAt) : Infinity;

export function filterQueue(items, { department, priority, assignment, sort }) {
  return items.filter(item =>
    (!department || item.department === department) &&
    (!priority || item.priority === priority) &&
    (!assignment || Boolean(item.assignedTo) === (assignment === 'Assigned'))
  ).sort((a, b) =>
    Number(a.status === 'Resolved') - Number(b.status === 'Resolved') ||
    (sort && a.status !== 'Resolved' && deadline(a) - deadline(b)) ||
    rank[b.priority] - rank[a.priority] ||
    (b.supportCount || 0) - (a.supportCount || 0)
  );
}

export function QueueFilters({ admin, filters, onChange, count, total }) {
  const { t } = useLanguage();
  function field(key, label, defaultLabel, options) {
    return (
      <label>
        {t(label)}
        <select name={key} value={filters[key] || ''}
          onChange={e => onChange({ ...filters, [key]: e.target.value })}>
          <option value="">{t(defaultLabel)}</option>
          {options.map(option => <option key={option} value={option}>{t(option)}</option>)}
        </select>
      </label>
    );
  }
  return (
    <div className="queue-filters">
      {admin && field('department', 'Department', 'All departments', ['Admin Review', ...departments])}
      {field('priority', 'Priority', 'All', ['High', 'Medium', 'Low'])}
      {field('assignment', 'Assignment', 'All', ['Assigned', 'Unassigned'])}
      {field('sort', 'Sort by', 'Priority', ['Earliest deadline'])}
      <div>
        <output>{count !== null && `${t('Showing')} ${count} / ${total}`}</output>
        <button type="button" disabled={!Object.values(filters).some(Boolean)}
          onClick={() => onChange({})}>{t('Reset filters')}</button>
      </div>
    </div>
  );
}
