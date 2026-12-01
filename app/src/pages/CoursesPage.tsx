import { EmptyState } from '../components/ui/EmptyState';

export default function CoursesPage() {
  return (
    <section className="page">
      <header className="page-header">
        <h1>My Courses</h1>
        <p>Courses you have created or imported.</p>
      </header>
      <EmptyState
        title="No courses yet"
        message="Course creation (manual entry, pasted text, PDF import) is coming in the next implementation phase."
      />
    </section>
  );
}
