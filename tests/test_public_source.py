import contextlib
import importlib.util
import io
import pathlib
import tempfile
import unittest
from unittest.mock import patch

path=pathlib.Path(__file__).resolve().parents[1]/'scripts/check_public_source.py'
spec=importlib.util.spec_from_file_location('check_public_source',path)
checker=importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)


class PublicArtworkTests(unittest.TestCase):
    def check(self, name, contents):
        with tempfile.TemporaryDirectory() as directory:
            root=pathlib.Path(directory)
            asset=root/name
            asset.parent.mkdir(parents=True,exist_ok=True)
            asset.write_bytes(contents)
            output=io.StringIO()
            with patch.object(checker,'ROOT',root), patch.object(checker,'files',return_value=[asset]), contextlib.redirect_stdout(output), contextlib.redirect_stderr(output):
                return checker.main(),output.getvalue()

    def test_accepts_reviewed_icon(self):
        result,_=self.check('assets/shorts-icon.png',(checker.ROOT/'assets/shorts-icon.png').read_bytes())
        self.assertEqual(result,0)

    def test_rejects_changes_to_reviewed_artwork(self):
        icon=(checker.ROOT/'assets/shorts-icon.png').read_bytes()
        result,message=self.check('assets/shorts-icon.png',icon+b'unreviewed content')
        self.assertEqual(result,1)
        self.assertIn('reviewed checksum',message)

    def test_keeps_rejecting_other_binary_files(self):
        result,message=self.check('assets/unknown.png',b'\x89PNG\r\n\x1a\n')
        self.assertEqual(result,1)
        self.assertIn('unexpected binary',message)


if __name__=='__main__':
    unittest.main()
