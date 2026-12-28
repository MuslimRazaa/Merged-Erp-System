import Nav from './Nav.jsx';
import { show } from '../ui/show.jsx';

export const drawMenu = () => show(document.getElementById('nav'), <Nav />);
