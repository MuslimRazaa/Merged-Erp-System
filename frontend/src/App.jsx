import Login from './shell/Login.jsx';
import PageBusy from './shell/PageBusy.jsx';
import Sidebar from './shell/Sidebar.jsx';
import Topbar from './shell/Topbar.jsx';
import PageHero from './shell/PageHero.jsx';
import Modals from './modals/index.jsx';

/* The frame of the app. #content is filled by the screen the router opens. */
export default function App() {
  return (
    <>
      <div id="toast-wrap" />
      <PageBusy />
      <Login />
      <div id="app">
        <Sidebar />
        <main>
          <Topbar />
          <PageHero />
          <div className="content" id="content" />
        </main>
      </div>
      <div id="swbar-slot" />
      <Modals />
    </>
  );
}
