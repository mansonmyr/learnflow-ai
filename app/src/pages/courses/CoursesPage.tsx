import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { useAuth } from '../../auth/AuthContext';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorMessage } from '../../components/ui/ErrorMessage';
import { listCourses } from '../../services/courseRepository';
import type { StoredCourse } from '../../services/courseRepository';

export default function CoursesPage() {
  const { user } = useAuth();
  const [courses, setCourses] = useState<StoredCourse[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    if (!user) return;
    setLoading(true);
    listCourses(user.uid)
      .then((result) => {
        if (!cancelled) setCourses(result);
      })
      .catch(() => {
        if (!cancelled) setError('Your courses could not be loaded. Check your connection and try again.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  return (
    <section className="page">
      <header className="page-header page-header-actions">
        <div>
          <h1>My Courses</h1>
          <p>Courses you have created or imported.</p>
        </div>
        <Link to="/courses/new" className="btn btn-primary">Add a course</Link>
      </header>

      {error && <ErrorMessage message={error} onRetry={() => setError(null)} />}

      {loading && <div className="state" role="status">Loading your courses…</div>}

      {!loading && !error && courses !== null && courses.length === 0 && (
        <EmptyState
          title="No courses yet"
          message="Create your first course manually, paste a syllabus, or import a PDF outline."
          action={<Link to="/courses/new" className="btn btn-primary">Add a course</Link>}
        />
      )}

      {!loading && courses !== null && courses.length > 0 && (
        <ul className="course-list">
          {courses.map((course) => (
            <li key={course.id} className="course-card glass-surface">
              <div className="course-card-main">
                <h2>{course.title}</h2>
                <p className="muted course-card-provider">
                  {course.provider ?? 'No provider set'}
                </p>
              </div>
              <div className="course-card-meta">
                {course.estimatedTotalMinutes !== null && (
                  <span>{Math.round(course.estimatedTotalMinutes / 60)} h est.</span>
                )}
                <span
                  className={`chip ${course.importStatus === 'confirmed' ? 'chip-ok' : 'chip-draft'}`}
                >
                  {course.importStatus === 'confirmed' ? 'Confirmed' : 'Draft'}
                </span>
                <Link to={`/courses/${course.id}`} className="btn btn-secondary">Open</Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
