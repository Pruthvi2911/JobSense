import { describe, expect, test, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Home from './Home.jsx';
import Header from './Header.jsx';
import Ticker from './Ticker.jsx';

const pdf = (name = 'cv.pdf', size = 10) =>
  new File([new Uint8Array(size)], name, { type: name.endsWith('.pdf') ? 'application/pdf' : 'text/plain' });

describe('Home', () => {
  test('a valid PDF is handed to onFile', async () => {
    const onFile = vi.fn();
    render(<Home onFile={onFile} onSample={() => {}} />);
    await userEvent.upload(screen.getByTestId('file-input'), pdf());
    expect(onFile).toHaveBeenCalledWith(expect.objectContaining({ name: 'cv.pdf' }));
  });

  test('a non-PDF is rejected in the browser, with no upload', () => {
    const onFile = vi.fn();
    render(<Home onFile={onFile} onSample={() => {}} />);
    // fireEvent, because userEvent.upload honours `accept` and would silently drop the file
    fireEvent.change(screen.getByTestId('file-input'), { target: { files: [pdf('cv.txt')] } });
    expect(onFile).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/not a PDF/);
  });

  test('a PDF over 5 MB is rejected', async () => {
    const onFile = vi.fn();
    render(<Home onFile={onFile} onSample={() => {}} />);
    await userEvent.upload(screen.getByTestId('file-input'), pdf('big.pdf', 5 * 1024 * 1024 + 1));
    expect(onFile).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/over 5 MB/);
  });

  test('dropping a file on the red half uploads it', () => {
    const onFile = vi.fn();
    render(<Home onFile={onFile} onSample={() => {}} />);
    fireEvent.drop(screen.getByRole('button', { name: /upload your resume/i }), {
      dataTransfer: { files: [pdf()] },
    });
    expect(onFile).toHaveBeenCalledTimes(1);
  });

  test('the sample button runs the sample, without opening the file picker', async () => {
    const onSample = vi.fn();
    render(<Home onFile={() => {}} onSample={onSample} />);
    const click = vi.spyOn(screen.getByTestId('file-input'), 'click');
    await userEvent.click(screen.getByRole('button', { name: /try a sample resume/i }));
    expect(onSample).toHaveBeenCalledTimes(1);
    expect(click).not.toHaveBeenCalled();
  });
});

describe('Header', () => {
  test('shows the job count and links Remote OK as the source', () => {
    render(<Header view="matches" savedCount={2} stats={{ totalJobs: 1284, lastUpdated: new Date().toISOString() }} onNav={() => {}} />);
    expect(screen.getByText('1,284 jobs indexed')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Remote OK' })).toHaveAttribute('href', 'https://remoteok.com');
    expect(screen.getByRole('button', { name: /saved/i })).toHaveTextContent('Saved2');
  });

  test('says jobs are loading when there are none yet', () => {
    render(<Header view="matches" savedCount={0} stats={{ totalJobs: 0, lastUpdated: null }} onNav={() => {}} />);
    expect(screen.getByText('Loading jobs…')).toBeInTheDocument();
  });

  test('nav buttons switch views', async () => {
    const onNav = vi.fn();
    render(<Header view="matches" savedCount={0} stats={null} onNav={onNav} />);
    await userEvent.click(screen.getByRole('button', { name: /saved/i }));
    expect(onNav).toHaveBeenCalledWith('saved');
  });
});

describe('Ticker', () => {
  test('renders nothing without jobs', () => {
    render(<Ticker jobs={[]} />);
    expect(screen.queryByTestId('ticker')).toBeNull();
  });
});
