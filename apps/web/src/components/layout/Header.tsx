
import { Bell, Search } from "lucide-react";

interface HeaderProps {
  title: string;
  description: string;
}

export default function Header({ title, description }: HeaderProps) {
  return (
    <header className="topbar">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>

      <div className="top-actions">
        <button className="icon-btn" aria-label="Search">
          <Search />
        </button>

        <button
          className="icon-btn notification"
          aria-label="Notifications"
        >
          <Bell />
        </button>

        <button className="profile-btn" aria-label="User profile">
          SD
        </button>
      </div>
    </header>
  );
}
