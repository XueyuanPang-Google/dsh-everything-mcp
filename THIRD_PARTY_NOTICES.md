# Third-party notices

This project (Everything Search for DeepSeek Harness) is licensed under the MIT License; see [LICENSE](LICENSE).
That license covers this project's own source code, documentation, artwork and scripts only.
The following third-party component is bundled in the package and remains under its own license.

## es.exe — Everything Command Line Interface 1.1.0.27

| Field | Value |
| --- | --- |
| Component | `server/bin/es.exe` — Everything Command Line Interface (`es.exe`), 138,832 bytes |
| Version | 1.1.0.27 (file version and `es.exe -version`) |
| Copyright | Copyright © 2024 voidtools (per the executable's version information); the Everything license text below is Copyright (C) 2018 David Carpenter |
| Upstream | voidtools — <https://www.voidtools.com/> |
| Download source | <https://www.voidtools.com/ES-1.1.0.27.zip> (linked from the official Command Line Interface page, <https://www.voidtools.com/support/everything/command_line_interface/>), retrieved 2027-01-02 |
| Official archive SHA-256 | `C8502D7C54A90340F3A1FDF6CA46783E3D548B6791F532EF98172D640A7B6449` |
| Bundled `es.exe` SHA-256 | `5101B3A6D9542DE378E077F4B8C66C4E608D3BFF088092427749B65FBB18B342` |
| Integrity | The bundled binary is byte-identical to the `es.exe` entry inside the official `ES-1.1.0.27.zip` archive (verified 2027-01-02). CI recomputes the SHA-256 and fails if it differs from this baseline. |
| License text source | <https://www.voidtools.com/License.txt>, retrieved 2027-01-02; reproduced verbatim below |

The bundled `es.exe` is redistributed unmodified. Everything itself is **not** included in this
package; users install it separately from voidtools. This project is not affiliated with or
endorsed by voidtools.

## License text (verbatim from https://www.voidtools.com/License.txt)

```text
Everything

	Copyright (C) 2018 David Carpenter

	Permission is hereby granted, free of charge, to any person obtaining a 
	copy of this software and associated documentation files (the "Software"), 
	to deal in the Software without restriction, including without limitation 
	the rights to use, copy, modify, merge, publish, distribute, sublicense, 
	and/or sell copies of the Software, and to permit persons to whom the 
	Software is furnished to do so, subject to the following conditions:

	The above copyright notice and this permission notice shall be included in 
	all copies or substantial portions of the Software.

	THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR 
	IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, 
	FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
	AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER 
	LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING 
	FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER 
	DEALINGS IN THE SOFTWARE.

Perl-Compatible Regular Expressions

	Copyright (c) 1997-2012 University of Cambridge

	Redistribution and use in source and binary forms, with or without
	modification, are permitted provided that the following conditions are met:

	* Redistributions of source code must retain the above copyright notice,
	  this list of conditions and the following disclaimer.

	* Redistributions in binary form must reproduce the above copyright
	  notice, this list of conditions and the following disclaimer in the
	  documentation and/or other materials provided with the distribution.

	* Neither the name of the University of Cambridge nor the names of its
	  contributors may be used to endorse or promote products derived from
	  this software without specific prior written permission.

	THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
	AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
	IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
	ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE
	LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
	CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
	SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
	INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
	CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
	ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
	POSSIBILITY OF SUCH DAMAGE.
```

The Everything license text above also covers the Perl-Compatible Regular Expressions
(PCRE) component that Everything's `es.exe` incorporates; both notices are reproduced here
as required when redistributing copies of the binary.
